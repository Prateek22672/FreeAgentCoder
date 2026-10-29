"""The model behind the chat: which provider and model answer, and the reply, streamed a piece at a time.

The key stays on the server (in .env) and is never sent to the page. With no key the chat runs in demo mode and
says so. The model is the provider's current one: LLM_MODEL chooses one by name; otherwise the server uses the
provider's usual model and, if the provider has retired it, picks again from the provider's own list.
"""

from __future__ import annotations

import asyncio
import json
import os
import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
# Each provider's address, the environment names its key may have, how its keys start, its usual model, and the
# names to prefer when picking another from its list.
PROVIDERS: list[dict] = json.loads(r"""__PROVIDERS__""")
# Turns of the conversation sent with each question: enough context, and a request that stays small.
MAX_TURNS = 20
MAX_CHARS = 8000


class ChatError(Exception):
    """A problem a person can act on, said in plain words (the page shows it as it is)."""


@dataclass
class Provider:
    id: str
    label: str
    base: str
    key: str
    model: str
    prefer: list[str] = field(default_factory=list)
    signup: str = ""


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


def provider() -> Provider | None:
    """The provider the key in .env belongs to, or the service LLM_BASE_URL names; None means demo mode."""
    key = _env("LLM_API_KEY")
    model = _env("LLM_MODEL")
    base = _env("LLM_BASE_URL")
    if base:
        return Provider("custom", "Custom model", base.rstrip("/"), key, model)
    for p in PROVIDERS:
        own = next((_env(name) for name in p["keys"] if _env(name)), "")
        if own or (key and any(key.startswith(start) for start in p["starts"])):
            return Provider(p["id"], p["label"], p["base"], own or key, model or p["model"], p["prefer"], p["signup"])
    if key:
        # A key that does not say whose it is: the first provider, whose answer will say if it is not theirs.
        p = PROVIDERS[0]
        return Provider(p["id"], p["label"], p["base"], key, model or p["model"], p["prefer"], p["signup"])
    return None


# The model picked when the usual one was retired, per provider, for as long as the server runs.
_picked: dict[str, str] = {}


def status() -> dict:
    p = provider()
    if p is None:
        return {"ok": True, "demo": True, "provider": None, "model": None}
    return {"ok": True, "demo": False, "provider": p.label, "model": _picked.get(p.id, p.model) or None}


def system_prompt() -> str:
    """prompt.md, without its comments."""
    path = ROOT / "prompt.md"
    text = path.read_text(encoding="utf-8") if path.exists() else "You are a helpful assistant."
    return re.sub(r"<!--.*?-->", "", text, flags=re.S).strip()


def conversation(messages: list[dict]) -> list[dict]:
    """The system prompt, then the latest turns, each kept to a sensible size."""
    turns = [
        {"role": m["role"], "content": str(m["content"])[:MAX_CHARS]}
        for m in messages
        if m.get("role") in ("user", "assistant") and str(m.get("content", "")).strip()
    ]
    return [{"role": "system", "content": system_prompt()}, *turns[-MAX_TURNS:]]


def _headers(p: Provider) -> dict:
    headers = {"Content-Type": "application/json"}
    if p.key:
        headers["Authorization"] = f"Bearer {p.key}"
    return headers


async def pick_model(client: httpx.AsyncClient, p: Provider) -> str | None:
    """A current model from the provider's own list, the preferred kinds first."""
    try:
        res = await client.get(f"{p.base}/models", headers=_headers(p))
    except httpx.HTTPError:
        return None
    if res.status_code != 200:
        return None
    ids = [str(m.get("id", "")).removeprefix("models/") for m in res.json().get("data", [])]
    for pattern in p.prefer:
        for model in ids:
            if re.search(pattern, model):
                return model
    chat = [m for m in ids if m and not re.search(r"embed|whisper|tts|guard|moderation|image|audio|rerank", m, re.I)]
    return chat[0] if chat else None


def explain(code: int, body: str, p: Provider) -> str:
    """What the provider's answer means for the person using the chat."""
    if code in (401, 403):
        fix = f"Get a new one at {p.signup}, put it in .env and restart the server." if p.signup else "Check the key in .env and restart the server."
        return f"The {p.label} key in .env was not accepted (it may be mistyped or revoked). {fix}"
    if code == 429:
        return f"{p.label} says there have been too many questions for now (its free limit). Wait a minute and ask again."
    try:
        detail = json.loads(body).get("error", {})
        message = detail.get("message", "") if isinstance(detail, dict) else str(detail)
    except ValueError:
        message = body
    return f"{p.label} could not answer ({code}): {message.strip()[:200] or 'no reason given'}."


async def reply(messages: list[dict]) -> AsyncIterator[str]:
    """The answer to the conversation, a piece at a time as the model writes it."""
    p = provider()
    if p is None:
        async for piece in demo(messages):
            yield piece
        return
    history = conversation(messages)
    async with httpx.AsyncClient(timeout=httpx.Timeout(90.0, connect=10.0)) as client:
        model = _picked.get(p.id, p.model)
        if not model:
            model = await pick_model(client, p) or ""
            if not model:
                raise ChatError("No model is set: put one in .env as LLM_MODEL and restart the server.")
            _picked[p.id] = model
        for attempt in range(2):
            try:
                async with client.stream("POST", f"{p.base}/chat/completions", headers=_headers(p), json={"model": model, "messages": history, "stream": True}) as res:
                    if res.status_code == 200:
                        async for line in res.aiter_lines():
                            if not line.startswith("data:"):
                                continue
                            data = line[5:].strip()
                            if data == "[DONE]":
                                return
                            try:
                                chunk = json.loads(data)
                            except ValueError:
                                continue
                            choices = chunk.get("choices") or []
                            piece = (choices[0].get("delta") or {}).get("content") if choices else None
                            if piece:
                                yield piece
                        return
                    body = (await res.aread()).decode("utf-8", "replace")
            except httpx.TimeoutException as error:
                raise ChatError(f"{p.label} took too long to answer. Ask again in a moment.") from error
            except httpx.HTTPError as error:
                raise ChatError(f"Could not reach {p.label}: check the internet connection.") from error
            # A retired or unknown model: pick a current one from the provider's list and ask again, once.
            retired = res.status_code in (400, 404) and re.search(r"model|decommission|not found|does not exist|deprecat", body, re.I)
            if attempt == 0 and retired and not _env("LLM_MODEL"):
                newer = await pick_model(client, p)
                if newer and newer != model:
                    _picked[p.id] = model = newer
                    continue
            raise ChatError(explain(res.status_code, body, p))


DEMO = (
    "Demo mode: there is no API key yet, so this is not a real answer. Put a free key in .env as LLM_API_KEY "
    "(from https://console.groq.com/keys or https://aistudio.google.com/apikey), restart the server, and the chat "
    "answers for real. You asked: "
)


async def demo(messages: list[dict]) -> AsyncIterator[str]:
    """A stand-in answer, streamed like a real one, so the whole chat works before there is a key."""
    asked = next((str(m.get("content", "")) for m in reversed(messages) if m.get("role") == "user"), "")
    delay = float(os.getenv("DEMO_DELAY_MS", "25")) / 1000
    for word in f"{DEMO}“{asked[:200]}”".split(" "):
        yield word + " "
        await asyncio.sleep(delay)
