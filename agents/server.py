"""
The agents' server. `npm run dev` starts it together with the app. To run it alone:

    .venv/bin/uvicorn agents.server:app --port 8010 --env-file .env.local
"""

import json
import os
import time
from collections.abc import AsyncIterator

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field, ValidationError

from . import graph
from .llm import Refused, log
from .memory import Memory

MAX_BODY = 48_000  # bytes: a Hindi letter takes three
PER_MINUTE = 4  # runs, each of three to five AI calls

app = FastAPI(title='Own agents', docs_url=None, redoc_url=None, openapi_url=None)


class Sent(BaseModel):
    reports: list[dict] = Field(min_length=1, max_length=7)
    ambition: str | None = None
    promise: dict | None = None
    todos: list[str] = []
    suggested: list[str] = []


async def who_is(request: Request) -> str:
    """Only people signed in to this app may use it."""
    authorization = request.headers.get('authorization')
    if not authorization:
        raise Refused(401, 'Sign in first')
    async with httpx.AsyncClient(timeout=8) as http:
        r = await http.get(
            f'{os.environ.get("VITE_SUPABASE_URL")}/auth/v1/user',
            headers={'authorization': authorization, 'apikey': os.environ.get('VITE_SUPABASE_ANON_KEY', '')},
        )
    if r.status_code != 200:
        raise Refused(401, 'Sign in first')
    return r.json()['id']


recent: dict[str, list[float]] = {}


def slow_down(uid: str) -> None:
    now = time.monotonic()
    calls = [t for t in recent.get(uid, []) if now - t < 60]
    if len(calls) >= PER_MINUTE:
        raise Refused(429, 'Too many requests. Wait a minute')
    recent[uid] = [*calls, now]


async def lines(sent: Sent, memory: Memory) -> AsyncIterator[str]:
    """One JSON object per line. The answer has already started, so a failure is a line too."""
    try:
        async for event in graph.run(sent.model_dump(), memory):
            yield json.dumps(event, ensure_ascii=False) + '\n'
    except Refused as e:
        yield json.dumps({'error': str(e), 'status': e.status}) + '\n'
    except Exception as e:
        log.error('The agents failed: %r', e)
        yield json.dumps({'error': 'The AI did not answer', 'status': 502}) + '\n'


@app.post('/api/coach')
async def coach(request: Request):
    try:
        uid = await who_is(request)
        body = await request.body()
        if len(body) > MAX_BODY:
            raise Refused(413, 'That is too long for the AI')
        try:
            sent = Sent.model_validate_json(body)
        except ValidationError:
            raise Refused(400, 'Unknown request') from None
        slow_down(uid)
    except Refused as e:
        return JSONResponse({'error': str(e)}, e.status)
    except httpx.HTTPError as e:
        log.error('Could not check who is asking: %r', e)
        return JSONResponse({'error': 'Could not check who is asking'}, 502)
    memory = Memory(uid, request.headers.get('authorization', ''))
    return StreamingResponse(lines(sent, memory), media_type='application/x-ndjson')
