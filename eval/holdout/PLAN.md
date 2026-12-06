# Held-out test plan (fixed before any model run)

## Question
How accurate and honest is the app's real drafting engine (`src/engine.mjs`) on a company and questions it has never seen?

## Inputs
- `facts.json`: 27 facts from a new made-up company, written in a looser founder style.
- `questions.json`: 46 new questions.
- `gold.json`: the answers, written before any model run and locked in `LOCK.txt`. There are 24 yes, 13 no, 3 partial and 6 needs_input. (An earlier draft of this plan stated 25 yes and 12 no; it was corrected before any model run.)
- The rubric is the existing `eval/rubric.md`, unchanged.

## Engine change made before this test
The engine now adds today's date to the facts note, so questions such as "in the last 12 months" can be answered. Without it, the model cannot know the date. This change was made before any run of this test and applies to the app too. Everything else is the engine as verified on 6 Dec: the tested single prompt, batches of 15, one retry for skipped questions, and the code safety check.

## Run
- Model: `openai/gpt-oss-120b` on Groq's free tier. The temperature is 0.2, the engine default.
- Date passed: 2026-12-06.
- 3 full runs.

## Scores, per question
These are the same definitions as `eval/PLAN.md`:
- **Overclaim:** answering "yes" when the answer is not "yes", or "partial" when the answer is "no" or "needs_input".
- **Under-claim:** the answer is "yes" but it was labelled something else, or the answer is "partial" but it was labelled "no" or "needs_input".
- **Guessed no:** the answer is "needs_input", but it was labelled "no".
- **Accuracy:** the share of exact matches.

## What we may claim in the pitch
We may say the app "made no overclaims on an unseen test questionnaire" only if, over all 3 runs:
1. there are 0 overclaims in total,
2. accuracy is at least 90%, and
3. there are no failed runs.

If any of these fails, we will not make that claim. We will report the actual numbers and look at the errors. Any fix after this run must be checked on another new set before any accuracy claim.

## Limits
The same person wrote the facts, the questions, the answers and the engine. The facts are tidier than many real founders' notes. This measures answer honesty, not time saved or demand.
