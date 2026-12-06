# Results, 2 Dec 2026

The model was `openai/gpt-oss-120b` on Groq's free tier, at temperature 0.2. The answers, rubric and pass rules are unchanged; see `LOCK.txt`.

## Single-prompt baseline: 3 runs of 43 questions
| Run | Correct | Serious errors (overclaims) | Under-claims | Missing answers |
|---|---|---|---|---|
| 1 | 42/43 | 0 | 1 (Q43: "no" where the answer was "partial") | 0 |
| 2 | 41/43 | 0 | 0 | 2 (Q42 and Q43 had no answer) |
| 3 | 43/43 | 0 | 0 | 0 |
| **Total** | **97.7%** | **0** | 1 | 2 |

It used 3 calls and 14,686 tokens.

## Decision: do not build the checker
Rule 1 in PLAN.md says the baseline must average at least one serious error per run. It made none, so the checker cannot pass. **The checker was not run**, which saved 18 calls. The first checker attempt was stopped by Groq's rate limit before it returned any answers.

## What this shows
- With confirmed founder facts and a clear rubric, one prompt on an open-weight model answered honestly. It didn't claim a control the facts did not support, including in the 7 questions whose answers weren't in the facts and in the threshold traps.
- A multi-step pipeline can't make that answer-honesty step meaningfully safer on this test.
- Any product value would have to come from elsewhere: collecting and confirming the founder's facts, reusing them across forms, handling real spreadsheet questionnaires, saving time, and tracking promises made to customers. This test did not measure any of those.

## Limits
- There were only 43 made-up questions with clean facts. Real questionnaires are longer, messier and come as spreadsheets.
- The same person wrote the facts, the questions, the answers and both approaches.
- This says nothing about whether founders would pay.
