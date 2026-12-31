"""Runs the real graph with made-up answers instead of Groq. No key and no internet needed."""

import json
import unittest
from datetime import UTC, datetime
from unittest.mock import patch

from fastapi.testclient import TestClient

from agents import graph, llm, memory, server
from agents.prompts import HINDI, HINGLISH, SAME, language
from agents.words import same

FOUND = {'headline': 'h', 'patterns': [], 'ambition': '', 'cause': '', 'question': 'q'}
SENT = {'reports': [{'day': 'Dec 5'}, {'day': 'Dec 12'}, {'day': 'Dec 19'}], 'todos': [], 'suggested': []}


def step(do):
    return {'do': do, 'why': 'because'}


def steps(*do):
    return {'steps': [step(d) for d in do]}


def checks(*problems):
    """One check per suggestion: '' keeps it, anything else throws it out for that reason."""
    fine = {'effect': 'e', 'fits': True, 'invented': '', 'kind': 'doing', 'known': False, 'possible': True}
    return {'checks': [{**fine, 'fits': not p, 'number': i, 'problem': p} for i, p in enumerate(problems, 1)]}


def claims(*truths):
    """One per claim: '' means the reports do say so, anything else is what they say instead."""
    return {'claims': [{'evidence': '', 'missing': t and 'made up', 'number': i, 'supported': not t, 'truth': t} for i, t in enumerate(truths, 1)]}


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
    async def run_with(self, *answers, mine=None, **sent):
        groq = Groq(*answers)
        with patch.object(llm, 'ask_one', groq), patch.object(llm.log, 'warning'):
            events = [e async for e in graph.run({**SENT, **sent}, mine)]
        self.assertEqual(groq.answers, [], 'every answer was asked for')
        return events[-1]['advice'], groq.asked, [e['step'] for e in events[:-1]]


class Agents(Case):
    async def test_only_what_the_reviewer_keeps_is_shown(self):
        advice, asked, order = await self.run_with(FOUND, TRUE, steps('a', 'b'), checks('too vague', ''), suggested=['old idea'])
        self.assertEqual(order, ['analyser', 'recommender', 'reviewer'])
        self.assertEqual(advice, {**FOUND, 'steps': [step('b')], 'dropped': [{**step('a'), 'problem': 'too vague'}], 'reviewed': True, 'before': []})
        self.assertEqual(asked[2][2]['already_suggested'], ['old idea'])
        self.assertEqual([len(user['reports']) for _, _, user in asked], [3, 3, 2, 2])
        self.assertEqual([m for m, _, _ in asked], [llm.LARGE, llm.OTHER, llm.LARGE, llm.OTHER])

    async def test_when_all_are_refused_it_tries_once_more_and_hears_why(self):
        advice, asked, _ = await self.run_with(FOUND, TRUE, steps('a'), checks('makes it worse'), steps('b'), checks(''))
        self.assertNotIn('rejected', asked[2][2])
        self.assertEqual(asked[4][2]['rejected'], [{**step('a'), 'problem': 'makes it worse'}])
        self.assertEqual(advice['steps'], [step('b')])

    async def test_and_then_it_stops(self):
        advice, asked, _ = await self.run_with(FOUND, TRUE, steps('a'), checks('x'), steps('b'), checks('y'))
        self.assertEqual([len(advice['steps']), len(advice['dropped']), len(asked)], [0, 2, 6])

    async def test_without_the_reviewer_the_steps_still_come(self):
        advice, _, _ = await self.run_with(FOUND, TRUE, steps('a'), RuntimeError('down'), RuntimeError('down'))
        self.assertEqual((advice['steps'], advice['reviewed']), ([step('a')], False))

    async def test_the_reviewer_must_check_every_step(self):
        advice, asked, _ = await self.run_with(FOUND, TRUE, steps('a', 'b'), checks(''), checks('', 'p'))
        self.assertEqual([m for m, _, _ in asked[3:]], [llm.OTHER, llm.SMALL])
        self.assertEqual(advice['steps'], [step('a')])

    async def test_a_headline_that_is_not_true_goes_back_to_the_analyser(self):
        better = {**FOUND, 'headline': 'true now'}
        advice, asked, order = await self.run_with(FOUND, claims('t', ''), better, TRUE, steps('a'), checks(''))
        self.assertEqual(order, ['analyser', 'analyser', 'recommender', 'reviewer'])
        self.assertEqual(asked[2][2]['wrong_claims'], [{'claim': 'h', 'problem': 'made up'}])
        self.assertEqual(advice['headline'], 'true now')

    async def test_after_two_looks_only_what_is_true_is_left(self):
        found = {**FOUND, 'cause': 'c', 'patterns': [{'text': t, 'days': ['Dec 5', 'Dec 12']} for t in ('p', 'q')]}
        # In order: headline, cause, question, then the patterns
        wrong = claims('only this is true', 'x', 'x', '', 'x')
        advice, asked, _ = await self.run_with(found, wrong, found, wrong, steps('a'), checks(''))
        self.assertEqual((advice['headline'], advice['cause'], advice['question']), ('only this is true', '', ''))
        self.assertEqual([p['text'] for p in advice['patterns']], ['p'])
        self.assertEqual(asked[4][2]['analysis']['headline'], 'only this is true', 'and the advice builds on that')

    async def test_without_a_fact_check_the_advice_still_comes(self):
        advice, _, _ = await self.run_with(FOUND, RuntimeError('down'), RuntimeError('down'), steps('a'), checks(''))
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
        advice, _, _ = await self.run_with({**FOUND, 'ambition': 'made up', 'patterns': patterns}, claims('', '', ''), steps('a'), checks(''))
        self.assertEqual(advice['patterns'], [{'text': 'late', 'days': ['Dec 5', 'Dec 12']}])
        self.assertEqual(advice['ambition'], '', 'there was none to speak of')

    async def test_nothing_that_is_on_the_list_already(self):
        advice, _, _ = await self.run_with(FOUND, TRUE, steps('Update CV.', 'Run one example.'), checks(''), todos=['update cv'])
        self.assertEqual(advice['steps'], [step('Run one example')])

    async def test_when_one_model_fails_the_other_gets_a_turn(self):
        _, asked, _ = await self.run_with(llm.Refused(429, 'busy'), FOUND, TRUE, steps('a'), checks(''))
        self.assertEqual([m for m, _, _ in asked[:2]], [llm.LARGE, llm.SMALL])

    def test_the_language_is_stated(self):
        self.assertEqual(language('Raat ko phone chalaya, subah late utha'), HINGLISH)
        self.assertEqual(language('आज जिम गया'), HINDI)
        self.assertEqual(language('Skipped the gym twice'), SAME)
        self.assertTrue(same('Gym जाओ!', 'gym जाओ'))
        self.assertFalse(same('की', 'का'))


class Memory(Case):
    PAST = [{'do': 'Walk ten minutes', 'day': 'Dec 5', 'outcome': 'done'}, {'do': 'Sleep by 11', 'day': 'Dec 12', 'outcome': 'not taken up'}]

    async def test_the_agents_see_what_became_of_earlier_suggestions(self):
        mine = Remembers(*self.PAST)
        advice, asked, _ = await self.run_with(FOUND, TRUE, steps('walk ten minutes.', 'b', 'c'), checks('', 'no'), mine=mine)
        self.assertEqual([user.get('suggested_before') for _, _, user in asked], [self.PAST, self.PAST, self.PAST, None])
        self.assertEqual(advice['steps'], [step('b')], 'the first was suggested before')
        self.assertEqual(advice['before'], ['done', 'not taken up'])
        self.assertEqual(mine.saved, [step('b')], 'what was thrown out is not remembered')

    async def test_a_broken_memory_does_not_stop_the_advice(self):
        advice, asked, _ = await self.run_with(FOUND, TRUE, steps('a'), checks(''), mine=Remembers(broken=True), suggested=['old idea'])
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
        r = self.ask(SENT, FOUND, TRUE, steps('a'), checks(''))
        got = [json.loads(line) for line in r.text.splitlines()]
        self.assertEqual([next(iter(x)) for x in got], ['step', 'step', 'step', 'advice'])

    def test_a_used_up_limit_is_told(self):
        busy = llm.Refused(429, 'busy')
        r = self.ask(SENT, busy, busy)
        self.assertEqual(json.loads(r.text.splitlines()[-1]), {'error': 'busy', 'status': 429})

    def test_bad_long_or_too_many_requests_are_refused(self):
        self.assertEqual(self.ask({'reports': []}).status_code, 400)
        self.assertEqual(self.ask({'reports': [{'x': 'a' * server.MAX_BODY}]}).status_code, 413)
        for _ in range(server.PER_MINUTE):
            self.assertEqual(self.ask(SENT, FOUND, TRUE, steps('a'), checks('')).status_code, 200)
        self.assertEqual(self.ask(SENT).status_code, 429)


if __name__ == '__main__':
    unittest.main()
