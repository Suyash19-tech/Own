"""Runs the real graph with made-up answers instead of Groq. No key and no internet needed."""

import json
import unittest
from datetime import UTC, datetime
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from agents import graph, llm, memory, research, server
from agents.prompts import HINDI, HINGLISH, SAME, language
from agents.words import same

FOUND = {'headline': 'h', 'patterns': [], 'ambition': '', 'cause': '', 'question': 'q'}
# With nothing to look up, as the analyser says it.
LOOKED = {**FOUND, 'topic': ''}
SENT = {'reports': [{'day': 'Dec 5'}, {'day': 'Dec 12'}, {'day': 'Dec 19'}], 'todos': [], 'suggested': []}


def step(do):
    return {'do': do, 'why': 'because'}


def said(do, source=0):
    return {**step(do), 'source': source}


def steps(*do):
    return {'steps': [said(d) for d in do]}


def checks(*problems):
    """One check per suggestion: '' keeps it, anything else throws it out for that reason."""
    fine = {'effect': 'e', 'fits': True, 'invented': '', 'kind': 'doing', 'known': False, 'possible': True}
    return {'checks': [{**fine, 'fits': not p, 'number': i, 'problem': p} for i, p in enumerate(problems, 1)]}


def claims(*truths):
    """One per claim: '' means the reports do say so, anything else is what they say instead."""
    return {'claims': [{'evidence': '', 'missing': t and 'made up', 'number': i, 'supported': not t, 'truth': t} for i, t in enumerate(truths, 1)]}


LONG = {**LOOKED, 'headline': 'one two three four five'}

# The analysis above makes two claims: its headline and its question.
TRUE = claims('', '')


class Groq:
    """Gives the answers in order, and remembers what was asked."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.asked = []

    async def __call__(self, model, job):
        self.asked.append((model, job.name, json.loads(job.user)))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


class Remembers:
    """A memory without a database."""

    def __init__(self, *before, broken=False):
        self.before, self.broken, self.saved = list(before), broken, []

    async def load(self):
        if self.broken:
            raise RuntimeError('down')
        return self.before

    async def save(self, steps):
        if self.broken:
            raise RuntimeError('down')
        self.saved += steps


class Case(unittest.IsolatedAsyncioTestCase):
    async def run_with(self, *answers, mine=None, web=None, **sent):
        groq = Groq(*answers)
        self.searched = []

        async def search(_, user):
            self.searched.append(user)
            if isinstance(web, tuple):
                return web
            raise RuntimeError('no web')

        research.found_before.clear()
        with patch.object(llm, 'ask_one', groq), patch.object(llm, 'search', search), patch.object(research, 'save'), patch.object(llm.log, 'warning'):
            events = [e async for e in graph.run({**SENT, **sent}, mine)]
        self.assertEqual(groq.answers, [], 'every answer was asked for')
        self.did = {e['did']: e['n'] for e in events if 'did' in e}
        return events[-1]['advice'], groq.asked, [e['step'] for e in events if 'step' in e]


class Agents(Case):
    async def test_only_what_the_reviewer_keeps_is_shown(self):
        advice, asked, order = await self.run_with(LOOKED, TRUE, steps('a', 'b'), checks('too vague', ''), suggested=['old idea'])
        self.assertEqual(order, ['analyser', 'recommender', 'reviewer'])
        self.assertEqual(advice, {**FOUND, 'steps': [step('b')], 'dropped': [{**step('a'), 'problem': 'too vague'}], 'reviewed': True, 'corrected': 0, 'topic': '', 'sources': [], 'before': []})
        self.assertEqual(self.did, {'analyser': 0, 'recommender': 2, 'reviewer': 1})
        self.assertEqual(asked[2][2]['already_suggested'], ['old idea'])
        self.assertEqual([len(user['reports']) for _, _, user in asked], [3, 3, 2, 2])
        self.assertEqual([m for m, _, _ in asked], [llm.LARGE, llm.OTHER, llm.LARGE, llm.OTHER])

    async def test_when_all_are_refused_it_tries_once_more_and_hears_why(self):
        advice, asked, _ = await self.run_with(LOOKED, TRUE, steps('a'), checks('makes it worse'), steps('b'), checks(''))
        self.assertNotIn('rejected', asked[2][2])
        self.assertEqual(asked[4][2]['rejected'], [{**step('a'), 'problem': 'makes it worse'}])
        self.assertEqual(advice['steps'], [step('b')])

    async def test_and_then_it_stops(self):
        advice, asked, _ = await self.run_with(LOOKED, TRUE, steps('a'), checks('x'), steps('b'), checks('y'))
        self.assertEqual([len(advice['steps']), len(advice['dropped']), len(asked)], [0, 2, 6])

    async def test_without_the_reviewer_the_steps_still_come(self):
        advice, _, _ = await self.run_with(LOOKED, TRUE, steps('a'), RuntimeError('down'), RuntimeError('down'))
        self.assertEqual((advice['steps'], advice['reviewed']), ([step('a')], False))

    async def test_the_reviewer_must_check_every_step(self):
        advice, asked, _ = await self.run_with(LOOKED, TRUE, steps('a', 'b'), checks(''), checks('', 'p'))
        self.assertEqual([m for m, _, _ in asked[3:]], [llm.OTHER, llm.SMALL])
        self.assertEqual(advice['steps'], [step('a')])

    async def test_a_headline_with_one_wrong_detail_is_corrected(self):
        advice, asked, _ = await self.run_with(LONG, claims('one two three four', ''), steps('a'), checks(''))
        self.assertEqual((advice['headline'], advice['corrected'], len(asked)), ('one two three four', 1, 4))

    async def test_a_headline_that_is_mostly_not_true_goes_back_to_the_analyser(self):
        better = {**LOOKED, 'headline': 'true now'}
        advice, asked, order = await self.run_with(LONG, claims('one', ''), better, TRUE, steps('a'), checks(''))
        self.assertEqual(order, ['analyser', 'analyser', 'recommender', 'reviewer'])
        self.assertEqual(asked[2][2]['wrong_claims'], [{'claim': LONG['headline'], 'problem': 'made up'}])
        self.assertEqual(advice['headline'], 'true now')

    async def test_after_two_looks_only_what_is_true_is_left(self):
        found = {**LONG, 'cause': 'c', 'patterns': [{'text': t, 'days': ['Dec 5', 'Dec 12']} for t in ('p', 'q')]}
        # In order: headline, cause, question, then the patterns
        wrong = claims('one', 'x', 'x', '', 'x')
        advice, asked, _ = await self.run_with(found, wrong, found, wrong, steps('a'), checks(''))
        self.assertEqual((advice['headline'], advice['cause'], advice['question']), ('p', '', ''), 'a pattern says more than what is left')
        self.assertEqual([p['text'] for p in advice['patterns']], ['p'])
        self.assertEqual(asked[4][2]['analysis']['headline'], 'p', 'and the advice builds on that')

    async def test_a_second_try_that_fails_does_not_lose_the_first(self):
        down = [RuntimeError('down'), RuntimeError('down')]
        advice, _, _ = await self.run_with(LONG, claims('true', ''), *down, steps('a'), checks(''))
        self.assertEqual((advice['headline'], advice['steps'], advice['corrected']), ('true', [step('a')], 1))
        advice, _, _ = await self.run_with(LOOKED, TRUE, steps('a'), checks('weak'), *down)
        self.assertEqual((advice['headline'], advice['steps'], advice['dropped']), ('h', [], [{**step('a'), 'problem': 'weak'}]))

    async def test_without_a_fact_check_the_advice_still_comes(self):
        advice, _, _ = await self.run_with(LOOKED, RuntimeError('down'), RuntimeError('down'), steps('a'), checks(''))
        self.assertEqual((advice['headline'], advice['steps']), ('h', [step('a')]))

    def test_one_thing_wrong_is_enough_to_drop_a_step(self):
        fine = checks('')['checks'][0]
        self.assertEqual(graph.trouble(fine), '')
        self.assertEqual(graph.trouble({**fine, 'invented': 'None.', 'problem': 'x'}), '')
        for bad in ({'kind': 'planning'}, {'kind': 'vague'}, {'possible': False}, {'invented': 'a canteen'}, {'known': True}, {'fits': False}):
            self.assertTrue(graph.trouble({**fine, **bad}), bad)
            self.assertEqual(graph.trouble({**fine, **bad, 'problem': 'because'}), 'because')

    async def test_a_pattern_needs_two_real_reports(self):
        patterns = [{'text': 'late', 'days': ['Dec 5', 'Dec 12', 'May 1']}, {'text': 'once', 'days': ['Dec 5', 'Dec 5']}]
        advice, _, _ = await self.run_with({**LOOKED, 'ambition': 'made up', 'patterns': patterns}, claims('', '', ''), steps('a'), checks(''))
        self.assertEqual(advice['patterns'], [{'text': 'late', 'days': ['Dec 5', 'Dec 12']}])
        self.assertEqual(advice['ambition'], '', 'there was none to speak of')

    async def test_nothing_that_is_on_the_list_already(self):
        advice, _, _ = await self.run_with(LOOKED, TRUE, steps('Update CV.', 'Run one example.'), checks(''), todos=['update cv'])
        self.assertEqual(advice['steps'], [step('Run one example')])

    async def test_when_one_model_fails_the_other_gets_a_turn(self):
        _, asked, _ = await self.run_with(llm.Refused(429, 'busy'), LOOKED, TRUE, steps('a'), checks(''))
        self.assertEqual([m for m, _, _ in asked[:2]], [llm.LARGE, llm.SMALL])

    def test_the_language_is_stated(self):
        self.assertEqual(language('Raat ko phone chalaya, subah late utha'), HINGLISH)
        self.assertEqual(language('आज जिम गया'), HINDI)
        self.assertEqual(language('Skipped the gym twice'), SAME)
        self.assertTrue(same('Gym जाओ!', 'gym जाओ'))
        self.assertFalse(same('की', 'का'))


class Researcher(Case):
    PAGE = {'title': 'LangGraph quickstart', 'url': 'https://docs.example.com/start/'}
    LINK = {'title': 'LangGraph quickstart', 'url': 'https://docs.example.com/start/', 'site': 'docs.example.com'}
    WEB = ('https://docs.example.com/start | Build a small graph\nhttps://made-up.example.com | Not in the results', [PAGE])

    async def test_a_step_may_start_from_a_page_that_was_really_found(self):
        answers = [{**FOUND, 'topic': 'LangGraph'}, TRUE, {'steps': [said('a', 1), said('b', 2), said('c')]}, checks('', '', '')]
        advice, asked, order = await self.run_with(*answers, web=self.WEB)
        self.assertEqual(order, ['analyser', 'researcher', 'recommender', 'reviewer'])
        self.assertEqual(advice['steps'], [{**step('a'), 'link': self.LINK}, step('b'), step('c')], 'there is no second page')
        self.assertEqual((advice['topic'], advice['sources']), ('LangGraph', [{**self.LINK, 'what': 'Build a small graph'}]))
        self.assertEqual([('sources' in user) for _, _, user in asked], [False, False, True, True])
        self.assertNotIn('https://', json.dumps(asked[2][2]['sources']))

    async def test_only_the_topic_goes_to_the_web(self):
        reports = [{'day': 'Dec 5', 'well': ['secret note']}]
        await self.run_with({**FOUND, 'topic': 'SQL joins'}, TRUE, steps('a'), checks(''), web=self.WEB, reports=reports, ambition='secret goal')
        self.assertEqual(self.searched, ['Topic: SQL joins'])

    async def test_nothing_to_look_up_means_no_search(self):
        for topic in ('', 'how do I stop fighting with my brother', 'mail me@example.com', 'call 98765', 'https://x.example'):
            advice, _, order = await self.run_with({**FOUND, 'topic': topic}, TRUE, steps('a'), checks(''), web=self.WEB)
            self.assertEqual((self.searched, advice['topic'], 'researcher' in order), ([], '', False), topic)
        for topic in ('Depression', 'getting over a breakup', 'personal loans', 'karz', 'sleep', 'Diabetes diet'):
            self.assertEqual(research.safe_topic(topic), '', topic)
        for topic in ('C++', 'Node.js', 'Class 12 maths', 'वेदिक गणित', 'Godot', 'relational databases'):
            self.assertEqual(research.safe_topic(topic), topic)

    async def test_without_the_web_the_advice_still_comes(self):
        advice, _, _ = await self.run_with({**FOUND, 'topic': 'LangGraph'}, TRUE, steps('a'), checks(''))
        self.assertEqual((advice['steps'], advice['sources']), ([step('a')], []))

    async def test_the_same_topic_is_not_searched_twice(self):
        calls = []

        async def search(_, user):
            calls.append(user)
            return self.WEB

        research.found_before.clear()
        with patch.object(llm, 'search', search), patch.object(research, 'save'):
            self.assertEqual(await research.research('LangGraph'), await research.research('langgraph'))
        self.assertEqual(len(calls), 1)

    def test_odd_addresses_and_titles(self):
        opened = {'title': 'docs.example.com - viewing lines [0 - 61] of 61', 'url': 'https://docs.example.com/start'}
        self.assertEqual(research.pick('- <https://docs.example.com/start/#a> | Do it', [opened, self.PAGE])[0]['title'], 'LangGraph quickstart')
        self.assertEqual(research.pick('https://docs.example.com/start | Do it', [opened])[0]['title'], 'docs.example.com')
        self.assertEqual(research.pick('http://x.example | a\njavascript:alert(1) | b\nnone', [{'title': 'x', 'url': 'http://x.example'}]), [])


class Limits(unittest.IsolatedAsyncioTestCase):
    """What happens when Groq says to wait, in its own words."""

    async def ask(self, *said):
        answers, waited, asked = list(said), [], []

        async def one(model, _):
            asked.append(model)
            a = answers.pop(0)
            if isinstance(a, str):
                r = httpx.Response(429, text=a, headers={'retry-after': '3'})
                raise llm.Refused(429, 'busy', llm.again(r))
            return a

        async def sleep(seconds):
            waited.append(seconds)

        with patch.object(llm, 'ask_one', one), patch.object(llm.asyncio, 'sleep', sleep), patch.object(llm.log, 'warning'):
            await llm.ask([llm.OTHER, llm.SMALL], llm.Job('x', '', '', {}), bool)
        return asked, waited

    async def test_some_seconds_are_waited_for(self):
        self.assertEqual(await self.ask('Please try again in 3.3s. Need more?', {'a': 1}), ([llm.OTHER, llm.OTHER], [3.8]))
        self.assertEqual(await self.ask('Please try again in 1000ms.', {'a': 1}), ([llm.OTHER, llm.OTHER], [1.5]))
        self.assertEqual(await self.ask('Slow down', {'a': 1}), ([llm.OTHER, llm.OTHER], [3.5]), 'then the header counts')

    async def test_it_may_have_to_wait_twice_but_not_for_ever(self):
        self.assertEqual(await self.ask('try again in 8s.', 'try again in 2s.', {'a': 1}), ([llm.OTHER] * 3, [8.5, 2.5]))
        self.assertEqual(await self.ask('try again in 12s.', 'try again in 12s.', {'a': 1}), ([llm.OTHER, llm.OTHER, llm.SMALL], [12.5]))

    async def test_a_used_up_day_is_not(self):
        for long in ('Please try again in 14m2.4s.', 'Please try again in 2h3m.', 'Please try again in 45s.'):
            self.assertEqual(await self.ask(long, {'a': 1}), ([llm.OTHER, llm.SMALL], []), long)


class Memory(Case):
    PAST = [{'do': 'Walk ten minutes', 'day': 'Dec 5', 'outcome': 'done'}, {'do': 'Sleep by 11', 'day': 'Dec 12', 'outcome': 'not taken up'}]

    async def test_the_agents_see_what_became_of_earlier_suggestions(self):
        mine = Remembers(*self.PAST)
        advice, asked, _ = await self.run_with(LOOKED, TRUE, steps('walk ten minutes.', 'b', 'c'), checks('', 'no'), mine=mine)
        self.assertEqual([user.get('suggested_before') for _, _, user in asked], [self.PAST, self.PAST, self.PAST, None])
        self.assertEqual(advice['steps'], [step('b')], 'the first was suggested before')
        self.assertEqual(advice['before'], ['done', 'not taken up'])
        self.assertEqual(mine.saved, [step('b')], 'what was thrown out is not remembered')

    async def test_a_broken_memory_does_not_stop_the_advice(self):
        advice, asked, _ = await self.run_with(LOOKED, TRUE, steps('a'), checks(''), mine=Remembers(broken=True), suggested=['old idea'])
        self.assertEqual(advice['steps'], [step('a')])
        self.assertEqual(asked[2][2]['already_suggested'], ['old idea'], 'then the browser helps out')

    def test_the_to_do_list_tells_what_became_of_it(self):
        old = {'text': 'Walk ten minutes', 'created_at': '2026-12-01T08:00:00+00:00'}
        now = datetime(2026, 12, 9, tzinfo=UTC)

        def todo(done_in=None, day='02', text='walk ten minutes'):
            return {'text': text, 'done_in': done_in, 'created_at': f'2026-12-{day}T08:00:00.12345+00:00'}

        self.assertEqual(memory.outcome(old, [todo(), todo('r')], now), 'done')
        self.assertEqual(memory.outcome(old, [todo()], now), 'on their list')
        self.assertEqual(memory.outcome(old, [todo('r', text='Walk')], now), 'not taken up')
        self.assertEqual(memory.outcome({**old, 'created_at': '2026-12-05T08:00:00+00:00'}, [todo('r')], now), 'not taken up', 'that was before')
        self.assertEqual(memory.outcome(old, [], datetime(2026, 12, 2, tzinfo=UTC)), 'just suggested')


class Server(unittest.TestCase):
    def setUp(self):
        server.recent.clear()
        self.http = TestClient(server.app)

    def ask(self, body, *answers):
        async def me(_):
            return 'me'

        with patch.object(server, 'Memory', lambda *_: Remembers()), patch.object(server, 'who_is', me), patch.object(llm, 'ask_one', Groq(*answers)), patch.object(llm.log, 'warning'):
            return self.http.post('/api/coach', json=body)

    def test_nobody_gets_in_without_signing_in(self):
        self.assertEqual(self.http.post('/api/coach', json=SENT).status_code, 401)

    def test_one_line_per_agent_and_then_the_advice(self):
        r = self.ask(SENT, LOOKED, TRUE, steps('a'), checks(''))
        got = [json.loads(line) for line in r.text.splitlines()]
        self.assertEqual([next(iter(x)) for x in got], ['step', 'did', 'step', 'did', 'step', 'did', 'advice'])

    def test_a_used_up_limit_is_told(self):
        busy = llm.Refused(429, 'busy')
        r = self.ask(SENT, busy, busy)
        self.assertEqual(json.loads(r.text.splitlines()[-1]), {'error': 'busy', 'status': 429})

    def test_bad_long_or_too_many_requests_are_refused(self):
        self.assertEqual(self.ask({'reports': []}).status_code, 400)
        self.assertEqual(self.ask({'reports': [{'x': 'a' * server.MAX_BODY}]}).status_code, 413)
        for _ in range(server.PER_MINUTE):
            self.assertEqual(self.ask(SENT, LOOKED, TRUE, steps('a'), checks('')).status_code, 200)
        self.assertEqual(self.ask(SENT).status_code, 429)


if __name__ == '__main__':
    unittest.main()
