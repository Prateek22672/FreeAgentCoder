# The free trial on Cloudflare Workers

The site's free Vercel plan counts every second a trial request waits for a model, and the trial is nearly all
waiting. This Worker runs the very same trial code (`lib/trialHandler.ts`) on Cloudflare Workers' free plan, which
counts only CPU time (about 1 ms of this code's own work per request) and allows 100,000 requests a day.

Vercel keeps the website, the admin and the counts, older extensions until they update, and stays the backup: an
extension from 0.6.8 that cannot reach the Worker asks the site instead.

## What must match the site

The Worker reads the same storage and the same secrets as the site, so a person's limits and counts are one.
In Vercel, open the `brain` project, Settings, Environment Variables, and copy **only the ones that are there**,
with exactly the same value:

| Setting | Why |
|---|---|
| `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) | the store, if the site uses Supabase |
| `KV_REST_API_URL` and `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`) | the store, if the site uses Upstash |
| `KEY_POOL_SECRET` (or, if the site has none, `ADMIN_PASSWORD`) | unlocks the pool's keys |
| `BRAIN_TRIAL_SALT` | must be the same, or everyone is counted twice and gets double the limits |

Values are typed into your own terminal when asked. Never paste them into a chat.

## Deploy (about 10 minutes, once)

From the repository's folder:

```
node apps/brain/worker/build.mjs
cd apps/brain/worker
npx wrangler@4.152.0 login
npx wrangler@4.152.0 secret put SUPABASE_URL
npx wrangler@4.152.0 secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler@4.152.0 secret put KEY_POOL_SECRET
npx wrangler@4.152.0 secret put BRAIN_TRIAL_SALT
npx wrangler@4.152.0 deploy
```

Use the `secret put` lines for the settings your site really has (see the table). The first one may ask to create
the Worker: answer yes. `deploy` prints the address, `https://freeagentcoder-trial.<your-name>.workers.dev`.

## Check, then switch

1. Open the address: it says "FreeAgentCoder free trial".
2. Before switching anyone: one real trial request is sent with a test install, and Cloudflare's Logs
   (Workers, freeagentcoder-trial, Logs) show its CPU time, which must stay well under 10 ms.
3. Switch: in the admin, Keys & trial, **Free trial address**, enter the address with `/v1` at the end
   (`https://freeagentcoder-trial.<your-name>.workers.dev/v1`) and save. Extensions from 0.6.8 move within a day.
4. Undo at any time: clear the field and save. They move back to the site.

## After a change to the trial code

`node apps/brain/worker/build.mjs`, then `npx wrangler@4.152.0 deploy` from this folder. The site deploys as before.
