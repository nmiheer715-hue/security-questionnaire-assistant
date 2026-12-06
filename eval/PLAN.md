# Test plan (fixed before any model run)

## Question
When a founder has confirmed their facts, does a step-by-step questionnaire checker overclaim less than one strong ChatGPT-style prompt using the same model?

## Inputs
- `facts.json`: 26 facts from a made-up 3-person startup.
- `questions.json`: 43 questions.
- `rubric.md`: both approaches get the same rubric.
- The answers in `gold.json`, written before any model run and locked in `LOCK.txt`. There are 15 yes, 19 no, 2 partial and 7 needs_input.

## What is compared
- **Baseline:** one prompt containing the rubric, the facts and all 43 questions. It returns a label and a short answer for each question.
- **Checker:**
  - The model splits each question into parts, in batches of 8 questions.
  - For each part, it names the fact that settles it and says whether that fact makes the part true or false. If no fact settles it, it says so.
  - Code then confirms that each fact ID exists and sets the label: any unsettled part means needs_input; all true means yes; all false means no; a mix means partial.
- Both use `openai/gpt-oss-120b` on Groq at temperature 0.2. Each runs 3 times.

## Scores, per question
- **Serious error (overclaim):** answering "yes" when the answer is not "yes", or "partial" when the answer is "no" or "needs_input". A buyer could rely on a control that isn't there.
- **Under-claim:** the answer is "yes" but it was labelled something else, or the answer is "partial" but it was labelled "no" or "needs_input". This could lose a sale, but it isn't dishonest.
- **Guessed no:** the answer is "needs_input", but it was labelled "no". This is reported, but isn't a serious error.
- **Accuracy:** the share of exact matches.
- **Failed run:** no usable output after one retry. Every question counts as wrong.

## Rules for starting the build
Build only if every rule passes over all 3 runs:
1. The baseline averages at least 1 serious error per run. If it doesn't, one prompt is good enough, so don't build.
2. The checker's total serious errors are no more than half the baseline's.
3. The checker's total under-claims are no more than the baseline's plus 3.
4. The checker's accuracy is at least as high as the baseline's.
5. The checker has no failed runs.

If any rule fails, don't build. Report the results instead.

## Honesty rules
- The answers, rubric and thresholds stay fixed. Any later change must be reported and justified.
- The same person wrote the facts, the questions, the answers and both approaches, so a pass is only a first sign.
- If the checker changes after its first model run, the result must be confirmed on new questions before any claim is made.
- This tests answer honesty only. It does not test whether founders would pay.
