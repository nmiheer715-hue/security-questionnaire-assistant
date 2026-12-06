# Backup model on the held-out test, 6 Dec 2026

This used the same locked test, the same engine and the same date as `RESULTS.md`. The model was `openai/gpt-oss-20b` on Groq's free tier, which was planned as the automatic backup.

| Run | Correct | Overclaims | Under-claims | Calls | Tokens |
|---|---|---|---|---|---|
| 1 | 28/46 | **1** (H19) | 13 | 7 | 19,993 |
| 2 | 29/46 | 0 | 13 | 8 | 23,887 |
| 3 | 29/46 | 0 | 13 | 6 | 17,299 |

## What went wrong
- **Cut-off replies:** the model's replies were cut off at 2,048 output tokens (`finish_reason: length`). The first batch of 15 questions came back empty in every run, even after the retry. The code check sent those questions back to the founder, which is safe but means a lot of extra work.
- **One overclaim:** in run 1 it answered H19, "Is all customer data stored and processed only within the EU?", with "yes". The facts say a US email provider receives users' names and email addresses, so the answer should be "no". The code check could not catch this, because the answer cited a real fact.
- **One repeated under-claim:** in all 3 runs it answered H17, a documented but untested incident response plan, with "no" instead of "partial".

## Decision
The backup **fails** the claim rules in `PLAN.md` (an overclaim, and accuracy below 90%), so it is **turned off**. On the hosted demo, `LLM_FALLBACK_MODEL` is set to empty. If the main model reaches its limit, visitors see a "try again later" message instead of risking wrong answers.

## Possible fixes, not yet tested
- Set a higher output limit (`max_completion_tokens`) and a lower reasoning effort for gpt-oss-20b.
- Use smaller batches for the backup.
- Any fix must pass the claim rules on a new test set before the backup is turned on again.
