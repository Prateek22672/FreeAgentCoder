# Models and providers

Free tiers change often, so check each provider's own page before relying on a number. [Free limits compared](https://www.freeagentcoder.com/free-ai-api-limits) has them side by side.

## Which providers are free

| Provider | Plan | Good to know |
| --- | --- | --- |
| Google Gemini | Free tier | 1M-token context; daily request quota |
| Groq | Free tier | Very fast; small per-minute token limit |
| NVIDIA | Free developer key | Nemotron models for complex work; about 40 requests a minute; key starts nvapi- |
| Mistral | Needs billing | Not free for the API: its free plan only works inside Mistral's own web console, so using a key here is paid per token (pay-as-you-go) |
| OpenRouter | Free models | 50 requests a day, or 1,000 after a one-time $10 top-up |
| Cohere | Optional | 1,000 calls a month; personal, non-commercial use only |
| OpenAI | Paid | Bring your own key |
| Anthropic | Paid | Bring your own key |

## The free trial

Until you add a key, tasks run on FreeAgentCoder's free trial: a daily allowance on the project's own keys, served through the project's site, which picks a free model that fits each step. The allowance resets at 00:00 UTC. It is there so the first task works straight away; your own free key is faster, private, and has no daily cap of ours.

You can also point it at a model on your own machine through Ollama, with no limits and nothing leaving your computer.

## How a task is routed

Every task is sized first. Each size has its own order of providers, built from the keys you have:

| Size | Order | Why |
| --- | --- | --- |
| Quick | Gemini Flash-Lite, then Groq | They answer in a second or two |
| Standard and hard | Gemini, then NVIDIA and OpenRouter | The strongest free models, with room for long, multi-file work |
| Paid | Anthropic → OpenAI | Only when no free key is active |

Within a provider, the key used least today goes first, so the load spreads across your keys. Cohere comes late because its monthly allowance runs out quickly. You can pin a model from the model menu at any time, and your other keys stay ready as fallbacks.

Some jobs need a particular ability. The screenshot reader and the scanned-PDF reader use vision-capable models only, and the lesson writer uses the fast chain. **Settings → Health** shows each job, the models serving it, and whether each key is working right now.

## What happens at a limit

The router walks the chain on every model call.

- **A model that errors** cools down for 15 to 60 seconds, doubling after each failure in a row, up to 5 minutes, while the next model answers.
- **A rate-limited model** is parked for as long as the provider asks, and the next one answers. With nothing else to try, a short wait is served in place.
- **A request too large for a free tier** teaches the router that model's real size for the rest of the session, and bigger requests go elsewhere.
- **A daily limit** sets that key aside until it resets. It recognises each provider's wording, such as Gemini's per-day quota and Groq's tokens-per-day limit.
- **If everything fails**, the panel lists each model and its reason in plain words.

## How limits are shown

Quota bars show only what a provider reports in its responses. Groq, OpenRouter, OpenAI and Anthropic report theirs; Gemini does not, so Gemini keys show your own usage only. **Limits across your keys** adds each provider's reported limits together, and a warning appears when a key drops below 10% of its limit.

## One key per account

A second key from the same account shares that account's limits, so it adds nothing. Making extra accounts to multiply a free tier breaks the providers' terms, and those keys tend to be banned together. The extension never suggests it; it suggests a different provider instead.
