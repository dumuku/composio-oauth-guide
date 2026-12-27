# Live research: setup and first run

The [hosted app](https://oauth-guide-chandra.suedeskink16.chatgpt.site/) uses its own Worker and D1 storage. See the [hosted setup](technical-decisions.md). The instructions below are for running the Next.js project locally with your own services.

The local template selects **Gemini 3.5 Flash-Lite** and **Tavily**, with Supabase for storage. This matches the hosted model. If you omit the model setting, the local client retains its earlier Gemini 3.6 Flash default. Local live research requires `npm run dev` and is disabled in production builds. A run never changes models. The connection check verifies metadata only.

## What you need

| Service | What to check |
|---|---|
| Google AI Studio | The key belongs to a project on the free tier **without a billing account**. Look up the request limits there, because Google does not publish them for this model. |
| Tavily | The free plan, with pay-as-you-go switched off. It has 1,000 credits a month. |
| Supabase | The file in `supabase/migrations` has been applied once. `supabase/verify.sql` shows only `ok`. |

**The application cannot prove that an account is free.** Limits of 0 dollars do not protect you either: a project with billing would still be charged.

On the free tier, Google may use what is sent to improve its products, and people may read it. So the application sends only the name or domain of a public app, text from public pages and its own instructions. Google does not allow the free tier for apps that you offer to users in the EEA, Switzerland or the United Kingdom.

## Settings

Fill in `.env.local` yourself. Never commit it.

```dotenv
SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
SUPABASE_SECRET_KEY=
RESEARCH_PROVIDER=gemini
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_API_KEY=
TAVILY_API_KEY=
GEMINI_RESEARCH_ENABLED=false
DAILY_RESEARCH_BUDGET_USD=0
RESEARCH_RUN_LIMIT_USD=0
RESEARCH_TIMEOUT_MS=280000
```

`RESEARCH_PROVIDER` selects exactly one provider. If a setting is missing or wrong, research stays off. It never moves on to another provider, model, key or project.

## Check before the first run

```powershell
npm.cmd run --silent check:connection
```

This also works while `GEMINI_RESEARCH_ENABLED` is `false`. It only reads: a table without its rows, the budget function, the description of the model and the usage of the Tavily plan. It shows no key and no record.

| It can confirm | It cannot confirm |
|---|---|
| The Supabase settings and the migration | That the Google project has no billing |
| That Google accepts the key and offers this model | How much of the Gemini quota is left |
| That Tavily accepts the key, and pay-as-you-go if Tavily reports it | That writing, searching and reading work |

`SKIP` marks what you have to check yourself. Settings that are already set in the terminal win over the file.

## One run

1. Set `GEMINI_RESEARCH_ENABLED=true` and restart `npm.cmd run dev`.
2. Open http://localhost:3000, enter one public app that is not in the library, and click **Research this app** once.
3. When it is finished, the terminal shows one line that starts with `Research run:`.
4. Set `GEMINI_RESEARCH_ENABLED=false` and restart. Saved guides keep working.

A run ends after 280 seconds at the latest. It asks Gemini at most 4 questions: identify, investigate, write and, if the checks find a problem, one correction. A normal run needs 3. Searches and page reads stay within 12 and 15, which is up to 15 Tavily credits. A visitor can start 5 runs in 24 hours, and failed runs count.

**Retries.** Only a busy service (HTTP 408, 429 or 5xx) or a stalled answer is tried again: up to 3 tries per question and 8 requests per run. The wait grows with a random part, and a wait that Google asks for is respected up to 30 seconds. A used-up daily quota, a refused key and an invalid request stop at once. No retry extends the 280 seconds.

## If it stops

| Message | Meaning |
|---|---|
| The research services are at their limit | Gemini or Tavily refused because of a quota. `problems` in the log line says which one. |
| The research service was temporarily unavailable | A service stayed busy after the retries, or did not answer in time. This says nothing about the app and is never stored as an answer. |
| A research service refused our request | A key, the project or the model is not accepted. Run the check again. |
| We could not open the documentation | Tavily found pages but could not read one. Nothing is concluded from that. |
| The result was not good enough to publish | The answer failed our checks even after the one correction. |
| We could not confirm whether this app offers OAuth | An honest open answer. With Supabase, the same name gets it again for 7 days. The hosted app does not keep it, so a later try starts fresh. |

## What to write down

Copy the `Research run:` line. It contains no key, no name of the app and no page content. A value of `null` means that the service did not report it. `costUsd` is `null` on purpose: nobody measured a cost. Compare it with the usage pages of Google and Tavily, and note the date, the name of the app and whether the sources in the guide support its main claims.

## The paid path

`RESEARCH_PROVIDER=anthropic` uses Claude Opus 5.6 with its own web tools. It needs `ANTHROPIC_API_KEY` and both dollar limits above 0, and every request must first reserve its estimated cost. The evaluation works only with this path. See `eval/CHANGES.md`.
