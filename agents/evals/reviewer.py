"""
Scores the reviewer on labelled examples. This asks Groq for real: two requests for each case.

    .venv/bin/python -m agents.evals.reviewer tune     while changing prompts
    .venv/bin/python -m agents.evals.reviewer test     once, at the end
"""

import asyncio
import sys
from collections import Counter

from dotenv import load_dotenv

from .. import graph
from .cases import CASES

PAUSE = 20  # seconds, for the limit per minute


async def judge(case: dict) -> list[tuple[str, bool, bool, str]]:
    """(what, should pass, did pass, text) for every suggestion and claim of one case."""
    about = {k: case.get(k) for k in ('reports', 'ambition', 'promise')} | {'todos': case.get('todos', [])}
    steps = [{'do': do, 'why': why} for _, do, why in case['steps']]
    out = await graph.reviewer({**about, 'steps': steps}, lambda _: None)
    if not out['reviewed']:
        raise RuntimeError('The reviewer did not answer')
    kept = {x['do'] for x in out['steps']}
    results = [('step', good, do in kept, do) for good, do, _ in case['steps']]

    # Claims go in as patterns, since those are simply left out when they are not true.
    await asyncio.sleep(PAUSE)
    claims = [c for _, c in case['claims']]
    analysis = {'headline': '', 'ambition': '', 'cause': '', 'question': '', 'patterns': [{'text': c, 'days': []} for c in claims]}
    out = await graph.fact_check({**about, 'analysis': analysis, 'looks': graph.LOOKS}, lambda _: None)
    if 'analysis' not in out:
        raise RuntimeError('The claims were not checked')
    left = {p['text'] for p in out['analysis']['patterns']}
    return results + [('claim', good, c in left, c) for good, c in case['claims']]


async def main(use: str) -> None:
    right, total = Counter(), Counter()
    for case in (c for c in CASES if c['use'] == use):
        for what, good, passed, text in await judge(case):
            kind = f'{"good" if good else "bad"} {what}s'
            total[kind] += 1
            right[kind] += good == passed
            if good != passed:
                print(f'  {case["name"]}: {"dropped a good" if good else "kept a bad"} {what}: {text}')
        await asyncio.sleep(PAUSE)
    for kind in total:
        print(f'{kind}: {right[kind]} of {total[kind]} right')


if __name__ == '__main__':
    load_dotenv('.env.local')
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else 'tune'))
