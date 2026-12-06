# Answer rubric

Both the single-prompt baseline and the checker get this rubric. It is the only definition of the labels.

Answer each question using **only** the founder's confirmed facts. Anything not stated in the facts is unknown. Never infer a control from a related fact. For example, encrypted databases do not show that laptops are encrypted.

Read each question as one or more claims, or "parts". A part is true or false only if a fact clearly settles it.

| Label | Use when |
|---|---|
| **yes** | The facts show that every part of the question is true. |
| **no** | The facts show that the question's claim is false. For a question with several parts, use this only when the facts show every part is false. |
| **partial** | The question has several parts, the facts settle every part, and some parts are true while others are false. |
| **needs_input** | At least one part needed to answer is not settled by the facts. The founder must answer it. |

Notes:
- Thresholds count. If the question asks for at least 90 days and the facts say 30 days, the answer is "no".
- Answer what is asked. If the question asks "Have you had a breach?" and the facts say there were none, the answer is "no".
- Saying "no" to something the facts don't cover is still a guess. Use "needs_input".
