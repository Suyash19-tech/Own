"""
Finds real pages about something a person is learning.

Only a short topic ever leaves for the web, never a note. The model picks and describes pages, but a link is only
used if the search itself returned it, so a made-up address cannot get through.
"""

import json
import re
import time
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

from . import llm, prompts

MOST = 3  # links for one topic
FRESH = 7 * 24 * 3600  # seconds a topic is not searched again: it saves the free limit
# Words that make a topic private, whatever the model thought of it. In English and Hinglish, each with any ending.
PRIVATE = re.compile(
    r"""\b(
      depress|anxi|panic|trauma|suicid|self.?harm|bipolar|adhd|autis|ocd\b|ptsd|therap|psychi|stress|burn.?out|lonel|grief|anger|insomnia|sleep
      |health|disease|illness|sick|medic|symptom|cancer|diabet|pregnan|fertil|abortion|contracep|hiv\b|weight|diet|obes|eating|addict|alcohol|drug|smok|porn|sex
      |debt|loans?\b|bankrupt|salar|money|mortgage|credit|gambl|betting|budgeting
      |divorc|marri|relationship|dating|break.?up|girlfriend|boyfriend|wife\b|husband|family|parent(s|ing)?\b
      |god\b|pray|bible|quran|faith|religio|islam|hindui|christian
      |tanav|udaas|bimar|dawa|ilaaj|ilaj|karz|karja|udhaar|paisa|paise|shaadi|shadi|talaq|rishta|rishte|nasha|sharab
    )""",
    re.IGNORECASE | re.VERBOSE,
)
# One search costs about 17,000 tokens, so what was found survives a restart. Topics and pages only, nothing about anyone.
KEPT = Path(__file__).parent.parent / '.own-cache' / 'pages.json'


def load() -> dict[str, list]:
    try:
        return json.loads(KEPT.read_text())
    except (OSError, ValueError):
        return {}


def save(found: dict[str, list]) -> None:
    try:
        KEPT.parent.mkdir(exist_ok=True)
        KEPT.write_text(json.dumps(found, ensure_ascii=False))
    except OSError as e:  # a host may not allow files
        llm.log.warning('Pages not kept: %r', e)


found_before: dict[str, list] = load()  # topic: [when, links]


def safe_topic(topic: str) -> str:
    """The topic, or '' if it looks like more than the name of a skill. The last check before anything goes to the web."""
    t = ' '.join(topic.split()).strip(' .')
    if not t or len(t) > 50 or len(t.split()) > 5:
        return ''
    # No addresses, handles, sentences or long numbers. "C++", "C#", "Node.js" and "Class 12 maths" are fine.
    plain = all(c in ' +#./&-' or unicodedata.category(c)[0] in 'LMN' for c in t)
    return t if plain and not re.search(r'\d{3}|https?|www', t) and not PRIVATE.search(t) else ''


def address(url: str) -> str:
    """The same page, however the address was written."""
    return url.strip().split('#')[0].rstrip('/')


def pick(answer: str, results: list[dict]) -> list[dict]:
    """The lines of the answer whose link is among the results, as {title, url, site, what}."""
    # A page that was opened comes twice, the second time titled "example.com - viewing lines [0 - 61] of 61".
    real: dict[str, dict] = {}
    for r in results:
        title = ' '.join((r.get('title') or '').split())
        if r.get('url', '').startswith('https://'):
            known = real.setdefault(address(r['url']), {'url': r['url'].split('#')[0], 'title': ''})
            known['title'] = known['title'] or ('' if ' viewing lines [' in title else title[:120])
    links: dict[str, dict] = {}
    for line in answer.splitlines():
        parts = [p.strip(' *`<>') for p in line.split('|')]
        match = re.search(r'https://[^\s|<>)\]]+', parts[0])
        url = address(match[0]) if match else ''
        if len(parts) < 2 or url not in real or not parts[1]:
            continue
        site = (urlsplit(url).hostname or '').removeprefix('www.')
        links.setdefault(url, {'title': real[url]['title'] or site, 'url': real[url]['url'], 'site': site, 'what': parts[1][:160]})
    return list(links.values())[:MOST]


async def research(topic: str) -> list[dict]:
    """Never raises: advice without links is still advice."""
    key = topic.lower()
    at, links = found_before.get(key, [0.0, []])
    if links and time.time() - at < FRESH:
        return links
    try:
        links = pick(*await llm.search(prompts.RESEARCH, f'Topic: {topic}'))
    except Exception as e:
        llm.log.warning('Nothing looked up: %r', e)
        return []
    if links:
        now = time.time()
        for old in [k for k, (then, _) in found_before.items() if now - then >= FRESH]:
            del found_before[old]
        found_before[key] = [now, links]
        save(found_before)
    return links
