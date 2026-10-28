"""The chat app: the page (public/) and the API it talks to. Start it from the project folder:

    Windows:        .venv\\Scripts\\python -m uvicorn app.main:app --reload --port 8000
    macOS, Linux:   .venv/bin/python -m uvicorn app.main:app --reload --port 8000

then open http://localhost:8000.
"""

from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import llm

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

app = FastAPI(title="__NAME__")


class Message(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(max_length=20000)


class ChatIn(BaseModel):
    messages: list[Message] = Field(min_length=1, max_length=200)


@app.get("/api/health")
def health() -> dict:
    """Whether the chat has a model behind it, and which (demo mode until there is a key)."""
    return llm.status()


@app.post("/api/chat")
async def chat(body: ChatIn):
    """The answer, streamed as plain text. A problem before the first word is a 502 with a plain message."""
    pieces = llm.reply([m.model_dump() for m in body.messages])
    try:
        first = await anext(pieces)
    except StopAsyncIteration:
        first = ""
    except llm.ChatError as error:
        return JSONResponse({"error": str(error)}, status_code=502)

    async def stream():
        yield first
        try:
            async for piece in pieces:
                yield piece
        except llm.ChatError as error:
            yield f"\n\n({error})"

    return StreamingResponse(stream(), media_type="text/plain; charset=utf-8", headers={"Cache-Control": "no-cache"})


# The page last, so /api/* is never shadowed by a file.
app.mount("/", StaticFiles(directory=ROOT / "public", html=True), name="page")
