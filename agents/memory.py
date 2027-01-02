"""
What the agents remember between runs, in Supabase (supabase/migrations/0005_memory.sql).

Everything is asked with the person's own login, so the database only ever shows their own rows.
"""

import os
from datetime import UTC, datetime, timedelta

import httpx

from .llm import log
from .words import same

LAST = 15  # how many suggestions are looked back at: each one costs tokens
SETTLED = timedelta(days=2)  # before that, not having done it yet says nothing


def outcome(suggestion: dict, todos: list[dict], now: datetime) -> str:
    """What became of a suggestion. "To do" on the Agents page puts its exact words on the to-do list."""
    made = datetime.fromisoformat(suggestion['created_at'])
    taken = [t for t in todos if same(t['text'], suggestion['text']) and datetime.fromisoformat(t['created_at']) >= made]
    if any(t['done_in'] for t in taken):
        return 'done'
    if taken:
        return 'on their list'
    return 'not taken up' if now - made > SETTLED else 'just suggested'


class Memory:
    def __init__(self, uid: str, authorization: str):
        self.uid = uid
        self.url = f'{os.environ.get("VITE_SUPABASE_URL")}/rest/v1'
        self.headers = {'authorization': authorization, 'apikey': os.environ.get('VITE_SUPABASE_ANON_KEY', '')}

    async def load(self) -> list[dict]:
        """The last suggestions, oldest first, each with what became of it."""
        # Friends' ticked to-dos can be readable too, so it has to ask for this person's only.
        mine = {'user_id': f'eq.{self.uid}', 'order': 'created_at.desc'}
        async with httpx.AsyncClient(timeout=5, headers=self.headers) as http:
            r = await http.get(f'{self.url}/suggestions', params={'select': 'text,created_at', 'limit': LAST, **mine})
            r.raise_for_status()
            suggestions = r.json()
            if not suggestions:
                return []
            r = await http.get(f'{self.url}/todos', params={'select': 'text,done_in,created_at', 'limit': 300, **mine})
            r.raise_for_status()
            todos = r.json()
        now = datetime.now(UTC)
        return [
            {'do': s['text'], 'day': f'{datetime.fromisoformat(s["created_at"]):%b} {datetime.fromisoformat(s["created_at"]).day}', 'outcome': outcome(s, todos, now)}
            for s in reversed(suggestions)
        ]

    async def save(self, steps: list[dict]) -> None:
        rows = [{'text': x['do'], 'why': x['why']} for x in steps]
        async with httpx.AsyncClient(timeout=5, headers=self.headers) as http:
            r = await http.post(f'{self.url}/suggestions', json=rows, headers={'prefer': 'return=minimal'})
            r.raise_for_status()


def explain(e: Exception) -> str:
    if isinstance(e, httpx.HTTPStatusError) and e.response.status_code == 404:
        return 'the table is missing. Run supabase/migrations/0005_memory.sql'
    return repr(e)


async def recall(memory: Memory | None) -> list[dict] | None:
    """None when there is no memory to use. Advice must never fail because of it."""
    if not memory:
        return None
    try:
        return await memory.load()
    except Exception as e:
        log.warning('No memory: %s', explain(e))
        return None


async def keep(memory: Memory | None, steps: list[dict]) -> None:
    if not memory or not steps:
        return
    try:
        await memory.save(steps)
    except Exception as e:
        log.warning('Not remembered: %s', explain(e))
