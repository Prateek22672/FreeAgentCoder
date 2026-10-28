// The chat page: sends the conversation to /api/chat and shows the reply as it streams in. The conversation is kept
// in this browser (localStorage), so a reload keeps it; "New chat" starts again.
const thread = document.getElementById('thread');
const welcome = document.getElementById('welcome');
const form = document.getElementById('composer');
const input = document.getElementById('message');
const send = document.getElementById('send');
const state = document.getElementById('state');
const KEY = 'chat:messages';

let messages = load();
let controller = null;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((m) => m && typeof m.content === 'string') : [];
  } catch {
    return [];
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(messages.slice(-40)));
  } catch {
    // Private browsing or a full store: the chat still works, it just is not kept.
  }
}

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Inline marks in already escaped text: `code`, **bold**, *italic* and links. */
const inline = (text) =>
  text
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

/** One block of text: its lines as paragraphs, lists (a list may follow a line such as "In short:") and headings. */
function block(text) {
  const out = [];
  let para = [];
  let list = null;
  const endPara = () => {
    if (para.length) out.push(`<p>${inline(escape(para.join('\n'))).replace(/\n/g, '<br>')}</p>`);
    para = [];
  };
  const endList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((item) => `<li>${inline(escape(item))}</li>`).join('')}</${list.tag}>`);
    list = null;
  };
  for (const line of text.split('\n')) {
    const item = /^\s*(?:([-*•])|\d+[.)]) (.*)/.exec(line);
    if (item) {
      const tag = item[1] ? 'ul' : 'ol';
      endPara();
      if (list && list.tag !== tag) endList();
      list ??= { tag, items: [] };
      list.items.push(item[2]);
    } else if (/^#{1,4} /.test(line)) {
      endPara();
      endList();
      out.push(`<p><strong>${inline(escape(line.replace(/^#{1,4} /, '')))}</strong></p>`);
    } else {
      endList();
      para.push(line);
    }
  }
  endPara();
  endList();
  return out.join('');
}

/** A reply as safe HTML: paragraphs, lists, headings and code blocks; everything else escaped. */
function render(text) {
  return text
    .split(/```/)
    .map((part, i) =>
      i % 2
        ? `<pre><code>${escape(part.replace(/^[\w-]*\n/, ''))}</code></pre>`
        : part
            .split(/\n{2,}/)
            .map((b) => b.trim())
            .filter(Boolean)
            .map(block)
            .join(''),
    )
    .join('');
}

function bubble(role, text) {
  welcome.hidden = true;
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  if (role === 'assistant') el.innerHTML = render(text);
  else el.textContent = text;
  thread.append(el);
  scroll();
  return el;
}

const scroll = () => thread.scrollTo({ top: thread.scrollHeight });

function busy(on) {
  form.classList.toggle('busy', on);
  send.setAttribute('aria-label', on ? 'Stop' : 'Send');
  send.disabled = !on && !input.value.trim();
}

async function ask(again = false) {
  const el = bubble('assistant', '');
  el.classList.add('pending');
  controller = new AbortController();
  busy(true);
  let answer = '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `The server answered ${res.status}.`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      answer += decoder.decode(value, { stream: true });
      el.classList.remove('pending');
      el.innerHTML = render(answer);
      scroll();
    }
    el.classList.remove('pending');
    if (!answer.trim()) el.innerHTML = render('(No answer came back. Try asking again.)');
    messages.push({ role: 'assistant', content: answer });
    save();
  } catch (error) {
    el.classList.remove('pending');
    if (error.name === 'AbortError') {
      // Stopped: keep what had arrived.
      if (answer) messages.push({ role: 'assistant', content: answer });
      else el.remove();
      save();
      return;
    }
    el.className = 'msg error';
    el.textContent = error.message || 'Something went wrong.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'ghost';
    retry.textContent = 'Try again';
    retry.addEventListener('click', () => {
      el.remove();
      ask(true);
    });
    el.append(document.createElement('br'), retry);
    if (again) retry.textContent = 'Try once more';
  } finally {
    controller = null;
    busy(false);
  }
}

function submit(text) {
  const content = text.trim();
  if (!content || controller) return;
  messages.push({ role: 'user', content });
  save();
  bubble('user', content);
  input.value = '';
  grow();
  ask();
}

function grow() {
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
  send.disabled = !controller && !input.value.trim();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (controller) controller.abort();
  else submit(input.value);
});
input.addEventListener('input', grow);
input.addEventListener('keydown', (event) => {
  // Enter sends; Shift+Enter starts a new line.
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
});
document.getElementById('suggestions').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) submit(button.textContent);
});
document.getElementById('new-chat').addEventListener('click', () => {
  if (controller) controller.abort();
  messages = [];
  save();
  thread.querySelectorAll('.msg').forEach((el) => el.remove());
  welcome.hidden = false;
  input.focus();
});

// What the server says about itself: which model answers, or that it is in demo mode until a key is added.
fetch('/api/health')
  .then((res) => res.json())
  .then((health) => {
    state.classList.toggle('demo', !!health.demo);
    state.classList.toggle('online', !health.demo);
    state.textContent = health.demo ? 'Demo mode · add an API key in .env' : `Online · ${health.provider}`;
    state.title = health.model ? `Model: ${health.model}` : '';
  })
  .catch(() => {
    state.textContent = 'The server is not answering';
  });

for (const m of messages) bubble(m.role === 'user' ? 'user' : 'assistant', m.content);
grow();
input.focus();
