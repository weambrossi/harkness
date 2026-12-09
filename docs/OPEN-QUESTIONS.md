# Open Questions

Decisions the v1 docs don't settle yet, found while breaking the build into tasks ([TASKS.md](TASKS.md)). Each names the task waiting on it and the interim behaviour that task ships with, so no work is blocked.

Answer a question by moving the decision into [SPEC.md](SPEC.md) (or [DESIGN.md](DESIGN.md)), then delete it here and update the matching task in TASKS.md. Question numbers are stable ids (code comments refer to them), so they aren't renumbered when one is answered.

Decided on 2026-12-09 and moved to SPEC: Q1 (move-on suggestion), Q2 (class energy), Q5 (timer zero keeps what's in play), Q8 (parking a question), Q9 (resume, auto-end after 24 h), Q11 (0–100), Q13 (ignored hands at half weight), Q14 (recency-weighted strength), Q15–Q16 (preset roster and default class).

## Live session

- **Q3.** **Does the 45-second hand timer keep running while the Teacher is answering another Student?** *(T4.2; interim: yes, it keeps running)*
- **Q4.** **What exactly is a "natural break" for follow-ups?** And is there a limit on follow-ups per original question? *(T4.10; interim: next review after the answer with no other hand up; one follow-up per question)*
- **Q6.** **How long a silence counts as a pause in speech** (and is it the same when answering a Student)? *(T6.2; interim: decided by spike R2)*
- **Q7.** **How is the suggested concept count per timer worked out?** *(T4.1; interim: a per-minute constant in `suggestConceptCount.ts`)*
- **Q10.** **Hands-free: should ending (and starting) a session work by voice?** *(T6.7)*

## Scoring and progress

- **Q12.** **Clarity "for a student at that knowledge level":** with mixed levels at the table, which level is the bar? *(T5.1; interim: each question judged at its asker's level; overall clarity at the class's median level)*

## Concepts and students

- **Q17.** **If the Teacher deleted an AI concept, should a later upload that covers it bring it back?** *(T2.3; interim: no, deleted stays deleted)*
- **Q18.** **What counts as "classroom changed" for regenerating briefs?** New material? Concept list edits? *(T3.7; interim: Student settings, concept list, and material set all count)*
- **Q19.** **Saved students vs classroom copies:** when the Teacher edits a saved Student, should classrooms that already use it update? *(T3.5; interim: no, classrooms hold copies)*

## Material, outline, whiteboard, settings

- **Q20.** **Outline:** per session or per classroom? Which formats? Display-only, or should Students and scoring use it? *(T7.2; interim: per session, paste or text/PDF, display-only)*
- **Q21.** **Whiteboard:** saved with the session (and shown in the report) or discarded at the end? *(T7.1; interim: discarded)*
- **Q22.** **Deleting a classroom:** delete its sessions, reports, and uploaded files too? *(T1.1; interim: yes, cascade with a clear confirm)*
- **Q23.** **Upload limits:** max file size / page count; which code file extensions; HEIC photos? *(T1.3, T7.3)*
- **Q24.** **Settings page:** what belongs there in v1 beyond the theme toggle? *(T0.3)*
- **Q25.** **Vision model:** use the strong tier's model (if it accepts images) or a separate config entry? *(T0.6, T7.3; interim: separate `MODEL_VISION`)*
- **Q26.** **Browser support:** the Web Speech API works best in Chrome/Edge. Is Chrome-only voice acceptable for v1? *(T6.1)*
