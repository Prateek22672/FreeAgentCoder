"""The chat works end to end without a key (demo mode), and a key is recognised by its provider."""

import pytest
from fastapi.testclient import TestClient

from app import llm
from app.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_key(monkeypatch):
    """Every test starts with no key at all, whatever .env holds."""
    for p in llm.PROVIDERS:
        for name in p["keys"]:
            monkeypatch.delenv(name, raising=False)
    for name in ("LLM_API_KEY", "LLM_MODEL", "LLM_BASE_URL"):
        monkeypatch.setenv(name, "")
    monkeypatch.setenv("DEMO_DELAY_MS", "0")


def test_health_says_demo_mode_without_a_key():
    assert client.get("/api/health").json() == {"ok": True, "demo": True, "provider": None, "model": None}


def test_a_question_gets_a_streamed_demo_answer():
    res = client.post("/api/chat", json={"messages": [{"role": "user", "content": "What is photosynthesis?"}]})
    assert res.status_code == 200
    assert res.text.startswith("Demo mode:")
    assert "What is photosynthesis?" in res.text


def test_an_empty_conversation_is_refused():
    assert client.post("/api/chat", json={"messages": []}).status_code == 422


def test_a_key_is_recognised_by_its_provider(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "gsk_example")
    assert llm.provider().id == "groq"
    monkeypatch.setenv("LLM_API_KEY", "AIzaExample")
    assert llm.provider().id == "gemini"


def test_the_conversation_sent_starts_with_the_prompt_and_keeps_the_latest_turns():
    turns = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"turn {i}"} for i in range(30)]
    sent = llm.conversation(turns)
    assert sent[0]["role"] == "system" and "<!--" not in sent[0]["content"]
    assert len(sent) == llm.MAX_TURNS + 1 and sent[-1]["content"] == "turn 29"


def test_the_page_is_served():
    res = client.get("/")
    assert res.status_code == 200 and "<textarea" in res.text
