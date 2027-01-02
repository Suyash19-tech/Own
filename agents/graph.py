"""
The coach, as a LangGraph graph:

    START -> recall -> analyser -> fact_check -> researcher -> recommender -> reviewer -> remember -> END
                          ^            |                            ^             |
                          + not true --+ (once)                     + all refused + (once)

Recall loads what was suggested before and what became of it, and remember saves what is suggested now.
The analyser finds what is true, the researcher looks up real pages when there is something to learn (only a short
topic goes to the web, see research.py), and the recommender turns it into steps. The reviewer, a different model,
looks twice: whether the reports really say what the analyser claims, and whether the steps would work.
"""

import json
import operator
from dataclasses import dataclass
from typing import Annotated, Any, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import StreamWriter

from . import llm, memory, prompts
from .research import research, safe_topic
from .words import same

LOOKS = 2  # how often the analyser may look
ROUNDS = 2  # how often the recommender may try


@dataclass
class Context:
    """What the nodes may use, but never put in the state or show to a model: it holds the person's login."""

    memory: memory.Memory | None = None


class State(TypedDict, total=False):
    # What the app sends
    reports: list[dict]
    ambition: str | None
    promise: dict | None
    todos: list[str]
    suggested: list[str]
    # What is remembered: {do, day, outcome} each. None without a memory
    before: list[dict] | None
    # What the agents add
    analysis: dict
    looks: int  # how often the analyser has looked
    settled: bool  # the analysis needs no more checking
    wrong_claims: list[dict]
    corrected: int  # how many claims were not in the reports
    topic: str  # what could be looked up, or ''
    sources: list[dict]  # {title, url, site, what} each
    steps: list[dict]
    dropped: Annotated[list[dict], operator.add]
    round: int
    reviewed: bool


# --- The shape each agent must answer in ---


def text(limit: int) -> dict:
    return {'type': 'string', 'description': f'At most {limit} characters'}


def shape(**fields: dict) -> dict:
    return {'type': 'object', 'properties': fields, 'required': list(fields), 'additionalProperties': False}


def many(item: dict) -> dict:
    return {'type': 'array', 'items': item}


ANALYSIS = shape(
    headline=text(280),
    patterns=many(shape(text=text(140), days=many({'type': 'string'}))),
    ambition=text(200),
    cause=text(140),
    question=text(160),
    topic=text(50),
)
YES_NO, NUMBER = {'type': 'boolean'}, {'type': 'integer'}
STEPS = shape(steps=many(shape(do=text(120), why=text(160), source=NUMBER)))
# Models fill these in alphabetical order, so they look for what is wrong before they decide.
CLAIMS = shape(claims=many(shape(evidence=text(160), missing=text(140), number=NUMBER, supported=YES_NO, truth=text(200))))
CHECKS = shape(
    checks=many(
        shape(
            effect=text(160),
            fits=YES_NO,
            invented=text(100),
            kind={'type': 'string', 'enum': ['doing', 'planning', 'vague']},
            known=YES_NO,
            number=NUMBER,
            possible=YES_NO,
            problem=text(140),
        )
    )
)


# --- Small helpers ---


def did(writer: StreamWriter, agent: str, what: list) -> None:
    """Lets the app show what an agent came back with, while the others are still at work."""
    writer({'did': agent, 'n': len(what)})


def dump(**what: Any) -> str:
    """JSON for the model, without the things that are missing."""
    return json.dumps({k: v for k, v in what.items() if v is not None}, ensure_ascii=False, separators=(',', ':'))


def facts(s: State) -> dict:
    return {'ambition': s.get('ambition'), 'open_promise': s.get('promise'), 'open_todos': s.get('todos', [])}


def complete(found: list[dict], count: int) -> bool:
    """An answer that skips a number is no answer."""
    return set(range(1, count + 1)) <= {x['number'] for x in found}


def by_number(answer: dict, name: str) -> dict[int, dict]:
    """The first answer for each number counts."""
    return {x['number']: x for x in reversed(answer[name])}


def trouble(c: dict) -> str:
    """Why a step has to go, or '' if it may stay. The reviewer looks at one thing at a time, and the decision is made here."""
    # Models sometimes write "none" where they should leave it empty.
    invented = c['invented'].strip(' .-').lower() not in ('', 'none', 'nothing', 'empty', 'n/a')
    reasons = [
        (c['kind'] == 'planning', 'This only plans it, instead of doing it.'),
        (c['kind'] == 'vague', 'You could not tell afterwards whether you did it.'),
        (not c['possible'], 'This cannot be done the way it is written.'),
        (invented, 'It rests on something you never wrote.'),
        (c['known'], 'This is on your list already.'),
        (not c['fits'], 'This does not fit what you wrote.'),
    ]
    first = next((why for bad, why in reasons if bad), '')
    return first and (c['problem'].strip()[:240] or first)


def latest(s: State) -> list[dict]:
    """The last two agents need no more than this, and it saves the free limit."""
    return s['reports'][-2:]


# --- Memory ---


async def recall(s: State, runtime: Runtime[Context]) -> State:
    return {'before': await memory.recall(runtime.context.memory)}


async def remember(s: State, runtime: Runtime[Context]) -> State:
    await memory.keep(runtime.context.memory, s['steps'])
    return {}


# --- The agents ---


async def analyser(s: State, writer: StreamWriter) -> State:
    writer({'step': 'analyser'})
    reports = s['reports']
    user = dump(reports=reports, suggested_before=s.get('before') or None, wrong_claims=s.get('wrong_claims') or None, **facts(s))
    single = 'There is only ONE report. Nothing can be repeating yet, so patterns is empty.' if len(reports) == 1 else ''
    job = llm.Job('analysis', f'{prompts.ANALYSE}\n{single}\n{prompts.language(user)}', user, ANALYSIS)
    try:
        a = await llm.ask([llm.LARGE, llm.SMALL], job, lambda x: bool(x['headline'].strip()))
    except Exception as e:
        if not s.get('looks'):
            raise
        llm.log.warning('No second look: %r', e)
        return {'settled': True}  # what was true of the first look is still there

    # A pattern without two real reports behind it is only a claim.
    real = {r.get('day') for r in reports}
    patterns = []
    for p in a['patterns']:
        days = [d for d in dict.fromkeys(p['days']) if d in real]
        if p['text'].strip() and len(days) > 1:
            patterns.append({'text': p['text'].strip()[:240], 'days': days})

    goal = s.get('ambition')
    about_goal = a['ambition'].strip()[:320]
    return {
        'analysis': {
            'headline': a['headline'].strip()[:500],
            'patterns': patterns[:3],
            'ambition': about_goal if goal and not same(about_goal, goal) else '',
            'cause': a['cause'].strip()[:240],
            'question': a['question'].strip()[:280],
        },
        'topic': safe_topic(a['topic']),
        'looks': s.get('looks', 0) + 1,
    }


async def fact_check(s: State, writer: StreamWriter) -> State:
    """The reviewer's first look. What is not in the reports must not become advice."""
    a = s['analysis']
    if s.get('settled'):
        did(writer, 'analyser', a['patterns'])
        return {'wrong_claims': []}
    # Each claim with where it stands: a field of the analysis, or a place in the list of patterns.
    claims = [(k, a[k]) for k in ('headline', 'ambition', 'cause', 'question') if a[k]]
    claims += [(i, p['text']) for i, p in enumerate(a['patterns'])]
    user = dump(reports=s['reports'], suggested_before=s.get('before') or None, claims=[f'{i}. {c}' for i, (_, c) in enumerate(claims, 1)], **facts(s))
    job = llm.Job('claims', f'{prompts.CHECK}\n{prompts.language(dump(reports=s["reports"]))} This goes for truth.', user, CLAIMS, effort='low', wait=8, room=1500)
    try:
        found = by_number(await llm.ask([llm.OTHER, llm.SMALL], job, lambda x: complete(x['claims'], len(claims))), 'claims')
    except Exception as e:
        llm.log.warning('Claims not checked: %r', e)
        did(writer, 'analyser', a['patterns'])
        return {'wrong_claims': []}  # as good as it was without this look

    wrong = {where: found[i] for i, (where, _) in enumerate(claims, 1) if not found[i]['supported']}
    # The headline is needed, so it is corrected, and so is what moved the ambition. Everything else can go.
    fixed = {k: '' if k in wrong else a[k] for k in ('ambition', 'cause', 'question')}
    if 'ambition' in wrong:
        fixed['ambition'] = wrong['ambition']['truth'].strip()[:320]
    patterns = [p for i, p in enumerate(a['patterns']) if i not in wrong]
    headline, again = a['headline'], False
    if 'headline' in wrong:
        truth = wrong['headline']['truth'].strip()[:500]
        # When most of it was not true, what is left says little. Then another look is worth it.
        if 2 * len(truth.split()) < len(headline.split()) or not truth:
            again = s['looks'] < LOOKS
            truth = next((p['text'] for p in patterns), truth)
        headline = truth or headline
    said = dict(claims)
    if not again:
        did(writer, 'analyser', patterns)
    return {
        'wrong_claims': [{'claim': said[w], 'problem': c['missing'].strip()} for w, c in wrong.items()] if again else [],
        'analysis': {**a, **fixed, 'headline': headline, 'patterns': patterns},
        'corrected': s.get('corrected', 0) + len(wrong),
    }


async def researcher(s: State, writer: StreamWriter) -> State:
    if not s['topic']:
        return {'sources': []}
    writer({'step': 'researcher'})
    sources = await research(s['topic'])
    did(writer, 'researcher', sources)
    return {'sources': sources}


def numbered(sources: list[dict]) -> list[dict] | None:
    """The pages as the models see them: without addresses, which they would only copy wrongly."""
    return [{'number': i, 'title': x['title'], 'site': x['site'], 'what': x['what']} for i, x in enumerate(sources, 1)] or None


async def recommender(s: State, writer: StreamWriter) -> State:
    writer({'step': 'recommender'})
    reports = latest(s)
    user = dump(
        analysis=s['analysis'],
        reports=reports,
        suggested_before=s.get('before') or None,
        already_suggested=s.get('suggested', []) if s.get('before') is None else None,
        rejected=[{k: x[k] for k in ('do', 'why', 'problem')} for x in s.get('dropped', [])] or None,
        sources=numbered(s['sources']),
        **facts(s),
    )
    job = llm.Job('steps', f'{prompts.RECOMMEND}\n{prompts.language(dump(reports=reports))}', user, STEPS)
    known = [*s.get('todos', []), *s.get('suggested', []), *(x['do'] for x in s.get('before') or [])]

    def fresh(a: dict) -> list[dict]:
        """Leaves out what is on their list or was suggested before."""
        steps = []
        for x in a['steps']:
            step = {'do': x['do'].strip()[:200].removesuffix('.').removesuffix('।'), 'why': x['why'].strip()[:240]}
            if 0 < x['source'] <= len(s['sources']):
                step['link'] = {k: s['sources'][x['source'] - 1][k] for k in ('title', 'url', 'site')}
            steps.append(step)
        return [x for x in steps if x['do'] and not any(same(k, x['do']) for k in known)]

    turn = s.get('round', 0) + 1
    try:
        answer = await llm.ask([llm.LARGE, llm.SMALL], job, lambda a: bool(fresh(a)))
    except Exception as e:
        if turn == 1:
            raise
        llm.log.warning('No second try: %r', e)
        return {'steps': [], 'round': turn}  # what was found is still worth showing
    steps = fresh(answer)[:3]
    did(writer, 'recommender', steps)
    return {'steps': steps, 'round': turn}


async def reviewer(s: State, writer: StreamWriter) -> State:
    reports, steps = latest(s), s['steps']
    if not steps:
        return {'reviewed': True}
    writer({'step': 'reviewer'})
    found = {k: s['analysis'][k] for k in ('headline', 'patterns', 'cause')} if s.get('analysis') else None
    user = dump(reports=reports, found=found, suggestions=[f'{i}. {x["do"]} ({x["why"]})' for i, x in enumerate(steps, 1)], sources=numbered(s.get('sources', [])), **facts(s))
    about = f'\n{prompts.SOURCES}' if s.get('sources') else ''
    system = f'{prompts.REVIEW}{about}\n{prompts.language(dump(reports=reports))} This goes for problem.'
    job = llm.Job('review', system, user, CHECKS, effort='low', wait=8, room=1500)
    try:
        checks = by_number(await llm.ask([llm.OTHER, llm.SMALL], job, lambda x: complete(x['checks'], len(steps))), 'checks')
    except Exception as e:
        llm.log.warning('Not reviewed: %r', e)
        return {'reviewed': False}  # the steps still count, marked as unchecked

    kept, dropped = [], []
    for i, step in enumerate(steps, 1):
        if problem := trouble(checks[i]):
            dropped.append({**step, 'problem': problem})
        else:
            kept.append(step)
    did(writer, 'reviewer', dropped)
    return {'steps': kept, 'dropped': dropped, 'reviewed': True}


def is_it_true(s: State) -> str:
    """Back to the analyser when little of its headline was true. wrong_claims is only filled when it may try again."""
    return 'analyser' if s.get('wrong_claims') else 'researcher'


def what_next(s: State) -> str:
    """Back to the recommender when nothing was good enough, but not forever."""
    if s['reviewed'] and not s['steps'] and s['round'] < ROUNDS:
        return 'recommender'
    return 'remember'


# --- The graph ---

builder = StateGraph(State, context_schema=Context)
builder.add_node('recall', recall)
builder.add_node('analyser', analyser)
builder.add_node('fact_check', fact_check)
builder.add_node('researcher', researcher)
builder.add_node('recommender', recommender)
builder.add_node('reviewer', reviewer)
builder.add_node('remember', remember)
builder.add_edge(START, 'recall')
builder.add_edge('recall', 'analyser')
builder.add_edge('analyser', 'fact_check')
builder.add_conditional_edges('fact_check', is_it_true, ['analyser', 'researcher'])
builder.add_edge('researcher', 'recommender')
builder.add_edge('recommender', 'reviewer')
builder.add_conditional_edges('reviewer', what_next, ['recommender', 'remember'])
builder.add_edge('remember', END)
graph = builder.compile()


async def run(sent: State, mine: memory.Memory | None = None):
    """Yields {'step': ...} as each agent starts, {'did': ..., 'n': ...} when it is done, and {'advice': ...} at the end."""
    s: State = {}
    async for mode, chunk in graph.astream(sent, context=Context(mine), stream_mode=['custom', 'values']):
        if mode == 'custom':
            yield chunk
        else:
            s = chunk
    yield {
        'advice': {
            **s['analysis'],
            'steps': s['steps'],
            'dropped': s.get('dropped', []),
            'reviewed': s['reviewed'],
            'corrected': s.get('corrected', 0),
            'topic': s['topic'],
            'sources': s['sources'],
            'before': [x['outcome'] for x in s.get('before') or []],
        }
    }
