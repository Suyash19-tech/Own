"""Talks to Groq. Runs on the server, so the key never reaches a browser."""

import json
import logging
import os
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

    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


@dataclass
class Job:
    name: str
    system: str
    user: str
    schema: dict
    effort: str = 'medium'
    wait: float = 14  # seconds one model may take
    room: int = 3000  # tokens for the answer. Groq holds these back from the limit per minute, used or not


async def ask_one(model: str, job: Job) -> dict:
    # GROQ_API is accepted as well, since that is what the key was first saved as.
    key = os.environ.get('GROQ_API_KEY') or os.environ.get('GROQ_API')
    if not key:
        raise Refused(503, 'AI is not set up')
    body: dict[str, Any] = {
        'model': model,
        'temperature': 0 if model == OTHER else 0.3,  # a judge should say the same twice
        'max_completion_tokens': job.room if model == OTHER else 3000,
        'messages': [{'role': 'system', 'content': job.system}, {'role': 'user', 'content': job.user}],
        'response_format': {'type': 'json_schema', 'json_schema': {'name': job.name, 'strict': True, 'schema': job.schema}},
    }
    if model != OTHER:
        body['reasoning_effort'] = job.effort
    async with httpx.AsyncClient(timeout=job.wait) as http:
        r = await http.post(GROQ, headers={'authorization': f'Bearer {key}'}, json=body)
    if r.status_code == 429:
        raise Refused(429, 'The free AI limit is used up for now')
    if r.status_code != 200:
        raise Refused(502, f'The AI did not answer ({r.status_code})')
    return json.loads(r.json()['choices'][0]['message']['content'])


async def ask(models: list[str], job: Job, good: Callable[[dict], bool]) -> dict:
    """Each model has its own free limit, so when one is busy, down or wrong, the next gets a turn."""
    last: Exception = Refused(502, 'The AI did not answer')
    for model in models:
        try:
            answer = await ask_one(model, job)
            if good(answer):
                return answer
            last = Refused(422, 'The answer could not be used')
        except Exception as e:
            last = e
        log.warning('%s did not manage %s: %r', model, job.name, last)
    raise last
