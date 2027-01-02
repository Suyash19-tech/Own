"""Talks to Groq. Runs on the server, so the key never reaches a browser."""

import asyncio
import json
import logging
import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import httpx

log = logging.getLogger('uvicorn.error')

GROQ = 'https://api.groq.com/openai/v1/chat/completions'
SMALL = 'openai/gpt-oss-20b'
LARGE = 'openai/gpt-oss-120b'
# Somebody else's eyes: a model of another make does not share the others' blind spots.
OTHER = 'qwen/qwen3.8-27b'


class Refused(Exception):
    """Something the app should be told about, with the HTTP status that fits it."""

    def __init__(self, status: int, message: str, again: float | None = None):
        super().__init__(message)
        self.status = status
        self.again = again  # seconds until asking again makes sense, if the AI said so


PATIENCE = 20  # seconds worth waiting for the limit per minute. A used up day takes longer than that


@dataclass
class Job:
    name: str
    system: str
    user: str
    schema: dict
    effort: str = 'medium'
    wait: float = 14  # seconds one model may take
    room: int = 3000  # tokens for the answer. Groq holds these back from the limit per minute, used or not


def again(r: httpx.Response) -> float | None:
    """How long Groq asks to wait. Its header counts in whole seconds, its message is more exact."""
    said = re.search(r'try again in (?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?', r.text)
    if said and any(said.groups()):
        h, m, s, unit = said.groups()
        return int(h or 0) * 3600 + int(m or 0) * 60 + float(s or 0) / (1000 if unit == 'ms' else 1)
    try:
        return float(r.headers['retry-after'])
    except (KeyError, ValueError):
        return None


async def post(body: dict, wait: float) -> dict:
    """One request to Groq. Returns the message."""
    # GROQ_API is accepted as well, since that is what the key was first saved as.
    key = os.environ.get('GROQ_API_KEY') or os.environ.get('GROQ_API')
    if not key:
        raise Refused(503, 'AI is not set up')
    async with httpx.AsyncClient(timeout=wait) as http:
        r = await http.post(GROQ, headers={'authorization': f'Bearer {key}'}, json=body)
    if r.status_code == 429:
        raise Refused(429, 'The free AI limit is used up for now', again(r))
    if r.status_code != 200:
        raise Refused(502, f'The AI did not answer ({r.status_code})')
    return r.json()['choices'][0]['message']


async def ask_one(model: str, job: Job) -> dict:
    body: dict[str, Any] = {
        'model': model,
        'temperature': 0 if model == OTHER else 0.3,  # a judge should say the same twice
        'max_completion_tokens': job.room if model == OTHER else 3000,
        'messages': [{'role': 'system', 'content': job.system}, {'role': 'user', 'content': job.user}],
        'response_format': {'type': 'json_schema', 'json_schema': {'name': job.name, 'strict': True, 'schema': job.schema}},
    }
    if model != OTHER:
        body['reasoning_effort'] = job.effort
    return json.loads((await post(body, job.wait))['content'])


async def ask_patiently(model: str, job: Job) -> dict:
    """Groq's waiting times are estimates, so it may take more than one."""
    left = PATIENCE
    while True:
        try:
            return await ask_one(model, job)
        except Refused as e:
            if e.again is None or e.again > left:
                raise
            await asyncio.sleep(e.again + 0.5)
            left -= e.again + 0.5


async def search(system: str, user: str) -> tuple[str, list[dict]]:
    """Lets a model search the web. Returns what it says, and the results it really got: {title, url} each."""
    body = {
        'model': SMALL,
        'temperature': 0.2,
        'max_completion_tokens': 2000,
        'reasoning_effort': 'low',
        'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}],
        'tools': [{'type': 'browser_search'}],
        'tool_choice': 'required',
    }
    said = await post(body, 25)
    results = [r for tool in said.get('executed_tools') or [] for r in (tool.get('search_results') or {}).get('results') or []]
    return said.get('content') or '', results


async def ask(models: list[str], job: Job, good: Callable[[dict], bool]) -> dict:
    """
    Each model has its own free limit, so when one is used up, down or wrong, the next gets a turn. When a model is
    only out of breath for some seconds, it is waited for: the first one named is the best for the job.
    """
    last: Exception = Refused(502, 'The AI did not answer')
    for model in models:
        try:
            answer = await ask_patiently(model, job)
            if good(answer):
                return answer
            last = Refused(422, 'The answer could not be used')
        except Exception as e:
            last = e
        log.warning('%s did not manage %s: %r', model, job.name, last)
    raise last
