# Switching on sign-in for Fyxable

The code is ready. Until the settings below are filled in, visitors see no login button and nothing changes for them.
Everything here is free. Keys go straight into Vercel, never into a chat or a file in this project.

## 1. A database for accounts

1. In Supabase, make a **new** project (not the one with the counts). Free plan.
2. Open **SQL Editor > New query**, paste all of `apps/brain/supabase/accounts.sql`, press **Run**.
3. Open **Project Settings > API Keys**. You need the project URL and the secret key (`sb_secret_…` or `service_role`).

A free Supabase project goes to sleep after a week without any use. The dashboard has a button to wake it.

## 2. GitHub

1. On GitHub: **Settings > Developer settings > OAuth Apps > New OAuth App**.
2. Name: `Fyxable`. Homepage: `https://www.freeagentcoder.com/fyxable`.
3. Callback address, exactly: `https://www.freeagentcoder.com/api/account/back/github`
4. Create it, then press **Generate a new client secret**.

## 3. Google

1. In Google Cloud Console, make a project, then open **Google Auth Platform** and fill in the app name and your email. Audience: **External**.
2. **Clients > Create client > Web application**.
3. Authorised redirect address, exactly: `https://www.freeagentcoder.com/api/account/back/google`
4. Under **Audience**, press **Publish app**. Otherwise only the test users you list can log in.

We ask only for the name and the email address, so Google does not ask for a review of the app.

## 4. The settings in Vercel

**Project > Settings > Environment Variables**, for Production:

| Name | Value |
| --- | --- |
| `ACCOUNTS_SUPABASE_URL` | the URL from step 1 |
| `ACCOUNTS_SUPABASE_KEY` | the secret key from step 1 |
| `ACCOUNTS_SECRET` | 32 or more random characters |
| `GITHUB_SIGNIN_ID`, `GITHUB_SIGNIN_SECRET` | from step 2 |
| `GOOGLE_SIGNIN_ID`, `GOOGLE_SIGNIN_SECRET` | from step 3 |

A long random value for `ACCOUNTS_SECRET`, made in a terminal:

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then deploy once more. One provider is enough to start: only the buttons with keys are shown.

## 5. work.freeagentcoder.com (when you want it)

1. Vercel: **Project > Settings > Domains > Add** `work.freeagentcoder.com`.
2. Cloudflare DNS: add the `CNAME` record that Vercel shows, name `work`, proxy **off** (grey cloud).

It shows the same app as `/fyxable`. The browser keeps the two addresses apart, so work that is only in the browser on
one does not appear on the other. Projects saved online appear on both.

## Check that it works

1. Open `/fyxable` in a private window, press **Log in**, choose GitHub.
2. Open a design. The bar should say **Saved online**.
3. Log in with Google in another browser, with the same email address. The same project should be there.

To see what people make: the Supabase view `account_titles`. It holds only titles, and only from people who ticked
"Help improve Fyxable".
