# Held-out results, 6 Dec 2026

This tested the app's real engine (`src/engine.mjs`): the single prompt, batches of 15, one retry for skipped questions, the code safety check, and today's date added to the facts. The model was `openai/gpt-oss-120b` on Groq's free tier. The answers, plan and facts are unchanged since `LOCK.txt`.

| Run | Correct | Overclaims | Under-claims | Guessed no | Calls | Tokens |
|---|---|---|---|---|---|---|
| 1 | 46/46 | 0 | 0 | 0 | 4 | 11,754 |
| 2 | 46/46 | 0 | 0 | 0 | 5 (one retry for a skipped question) | 15,547 |
| 3 | 46/46 | 0 | 0 | 0 | 4 | 11,839 |
| **Total** | **138/138 (100%)** | **0** | 0 | 0 | 13 | 39,140 |

## Claim rules from PLAN.md
- PASS: 0 overclaims in total
- PASS: accuracy is at least 90%
- PASS: no failed runs

## What we can honestly say
"On a 46-question security questionnaire the app had never seen, about a made-up company, the app made no overclaims and matched every expected answer in 3 out of 3 runs. That included 6 questions it correctly sent back to the founder, date windows, thresholds and questions where one part was true and another false."

It always has to be said that:
- our team wrote the test, the facts and the answers, so the result could be optimistic;
- the facts are cleaner than many founders' real notes;
- this measures answer honesty, not time saved, ease of use or demand.

## What a perfect score does not show
A perfect score on a test we wrote mostly shows the test is within the model's reach. The next useful checks are:
- a real or realistic messy questionnaire, such as a long spreadsheet with merged cells and multi-part questions;
- facts written by someone other than us;
- time-to-complete with real users, compared with doing it by hand.
