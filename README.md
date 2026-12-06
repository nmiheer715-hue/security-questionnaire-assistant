# Security Questionnaire Assistant

Helps early-stage B2B founders answer customer security questionnaires **honestly and quickly**, using only facts the founder has confirmed.

Small startups often get a 40–200 question security form late in a sales deal. Founders either spend hours on it, or copy answers that promise more than they really do. This agent drafts every answer from the founder's confirmed facts, sends back anything it can't support, and keeps a record of what each customer was told.

## How it works
1. **Confirm facts (human checkpoint).** The founder writes and ticks the facts about their company, including what they *don't* do. Only confirmed facts are ever used.
2. **Upload the questionnaire.** It accepts Excel (.xlsx) or CSV. The app finds the question column, header row and answer column, and the founder can correct them.
3. **Draft.** An open-weight model drafts a label (yes / no / partially / needs input) and a short answer for each question, citing the facts it used. Code then checks every answer: an answer without a valid confirmed fact is sent back to the founder.
4. **Review (human checkpoint).** The founder answers anything marked *Needs your input*, and that answer can be saved as a new fact for future forms. The founder edits and approves each answer. Only approved answers are exported.
5. **Export and promise record.** Answers are written into a copy of the customer's own file. Every export is recorded, and if a fact later changes, the app flags which answers to which customers relied on it.

Nothing is sent to the customer automatically.

```mermaid
flowchart LR
  F[Founder confirms facts] --> S[(Facts store)]
  Q[Customer questionnaire\n.xlsx / .csv] --> P[Parse & find questions]
  P --> D[Draft: open-weight LLM\nfacts + rubric, batches of 15]
  S --> D
  D --> G{Code check:\nvalid confirmed fact cited?}
  G -- no --> N[Needs founder input]
  G -- yes --> R[Founder reviews & approves]
  N --> R
  N -. new fact .-> S
  R --> E[Export filled copy]
  E --> L[(Promise record)]
  S -. fact changed .-> L
```

## Run it locally
Requirements: Node.js 20 or newer, and a free [Groq](https://console.groq.com) API key, or any OpenAI-compatible endpoint.

```bash
npm ci
cp .env.example .env   # then add your key to .env
npm start              # open http://127.0.0.1:3000
npm test               # tests that make no model calls
```

To try it without your own data: in step 1, click **Load demo facts** and tick the facts. In step 2, click **Use demo questionnaire**.

## Hosted demo
`render.yaml` deploys the app to Render's free plan. The key is entered in the Render dashboard, never in the repository. With `PUBLIC_DEMO=1`:
- each browser gets its own workspace, so visitors can't see each other's facts;
- each visitor is limited to `DRAFTS_PER_DAY` drafts per day, to protect the free AI allowance;
- a banner asks visitors to use made-up data only, and data is deleted when the server restarts.

## Models (runtime)
- **Main model:** `openai/gpt-oss-120b`, an open-weight model, on Groq's free tier.
- **Backup model:** supported, but **turned off**. The app can switch automatically to a second model when the main one hits its free-tier limit. `openai/gpt-oss-20b` failed our held-out test, with cut-off replies and one overclaim ([results](eval/holdout/RESULTS-backup.md)), so the demo shows "try again later" instead.
- **Typical cost:** a 46-question form took 4–5 calls and about 12,000–15,500 tokens in our held-out test.

## Evaluation
All test data is made up. The answers were written and locked with file fingerprints before any model run.

| Test | Result |
|---|---|
| Does a multi-step checker beat one strong prompt? (`eval/`, 43 questions) | **No.** One prompt with confirmed facts and a clear rubric made 0 overclaims in 3 runs and scored 97.7%, so the simpler, cheaper design was chosen ([results](eval/RESULTS.md)). |
| Held-out test on a new company and 46 unseen questions (`eval/holdout/`) | **138/138 correct, 0 overclaims, 3 of 3 runs**, including date windows, thresholds, mixed true/false questions and 6 questions correctly sent back to the founder ([results](eval/holdout/RESULTS.md)). |
| Same held-out test on the planned backup model, gpt-oss-20b | **Failed:** 86/138, 1 overclaim, with replies cut off at 2,048 tokens. The backup is turned off ([results](eval/holdout/RESULTS-backup.md)). |

**Limits:** our team wrote the test facts, questions and answers, so these results may be optimistic. Real questionnaires and founders' notes are messier. Time saved has not yet been measured with real users.

## Responsible AI
- **Honesty first:** answers come only from confirmed facts. Unsupported claims are blocked by code, not just by the prompt.
- **Human in control:** the founder confirms facts before drafting and approves every answer before export. Nothing is sent automatically.
- **Visible reasoning:** every answer shows the facts it is based on.
- **Not certification:** the tool does not certify compliance, and drafts can still be wrong.
- **Privacy:** the API key stays on the server. Locally, data stays in `data/` on your computer, apart from the model call. Free AI tiers may log requests, so use made-up data on the public demo.

## AI disclosure
- **Runtime:** answers are drafted by `openai/gpt-oss-120b` through Groq's free tier. A backup model is supported but turned off.
- **Development:** this project was built with help from Claude Code (Anthropic), for research, code, tests and documentation. The team reviewed and directed the work.

## Project layout
- `server.mjs`: Express server and API.
- `src/engine.mjs`: drafting, batches and the code safety check.
- `src/baseline.mjs`: the evaluated single prompt.
- `src/llm.mjs`: OpenAI-compatible client with the backup model.
- `src/sheets.mjs`: CSV and Excel reading and writing.
- `src/store.mjs`: facts, workspaces and the promise record.
- `public/`: the browser app, in vanilla JS with no build step.
- `eval/`: evaluation data, runners and results.
- `test/`: tests that make no model calls.
