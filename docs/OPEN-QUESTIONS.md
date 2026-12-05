# Open Questions

Decisions the v1 docs don't settle yet, found while breaking the build into tasks ([TASKS.md](TASKS.md)). Each names the task waiting on it and the interim behaviour that task ships with, so no work is blocked.

Answer a question by moving the decision into [SPEC.md](SPEC.md) (or [DESIGN.md](DESIGN.md)), then delete it here and update the matching task in TASKS.md.

## Live session

1. **Guided mode: how does the session move to the next concept?** Teacher clicks next, Teacher says so, or Harkness detects the topic is done (A4 already returns `topicEnded`)? *(T4.5; interim: manual next/previous in the top bar)*
2. **How often should hands go up?** Baseline chance at a plain pause, max hands up at once, max questions per Student per session. *(T4.7; interim: knobs in `tuning.ts`, tuned in T4.13)*
3. **Does the 45-second hand timer keep running while the Teacher is answering another Student?** *(T4.2; interim: yes, it keeps running)*
4. **What exactly is a "natural break" for follow-ups?** And is there a limit on follow-ups per original question? *(T4.10; interim: next review after the answer with no other hand up; one follow-up per question)*
5. **After timer zero, can hands already up still be called on, and are queued follow-ups still asked?** "No new hands" suggests follow-ups are dropped. *(T4.2, T4.10; interim: existing hands stay callable until they expire; follow-ups dropped and left unresolved)*
6. **How long a silence counts as a pause in speech** (and is it the same when answering a Student)? *(T6.2; interim: decided by spike R2)*
7. **How is the suggested concept count per timer worked out?** *(T4.1; interim: a per-minute constant in `suggestConceptCount.ts`)*
8. **Can the Teacher dismiss a called-on question without answering it** (e.g. "let's come back to that")? *(T4.8; interim: no; the next message is the answer)*
9. **What happens to a session that's abandoned** (tab closed mid-session)? Resume, auto-end and score, or discard? *(T4.3; interim: reopening resumes it if not ended)*
10. **Hands-free: should ending (and starting) a session work by voice?** *(T6.7)*

## Scoring and progress

11. **Score display scale:** 0–100, percentage, letter grade? Same scale for per-question scores? *(T5.3; interim: stored 0–100, shown as a number)*
12. **Clarity "for a student at that knowledge level":** with mixed levels at the table, which level is the bar? *(T5.1; interim: each question judged at its asker's level; overall clarity at the class's median level)*
13. **Do ignored (expired) hands count against "Resolving confusion"?** And what is the metric when no questions were asked? *(T5.1)*
14. **Concept strength across sessions:** latest session, average, or weighted toward recent sessions? What thresholds map to strong/okay/weak? *(T8.1)*

## Concepts and students

15. **Preset roster:** the ~6 presets' names, personas, knowledge levels, Blob shapes, Blob colours (the classroom palette is off-limits for Students), and ElevenLabs voice IDs. *(T3.1, T3.2)*
16. **Default class:** which presets (and how many) are seated for "start a class in one click"? *(T3.4)*
17. **If the Teacher deleted an AI concept, should a later upload that covers it bring it back?** *(T2.3; interim: no, deleted stays deleted)*
18. **What counts as "classroom changed" for regenerating briefs?** New material? Concept list edits? *(T3.7; interim: Student settings, concept list, and material set all count)*
19. **Saved students vs classroom copies:** when the Teacher edits a saved Student, should classrooms that already use it update? *(T3.5; interim: no, classrooms hold copies)*

## Material, outline, whiteboard, settings

20. **Outline:** per session or per classroom? Which formats? Display-only, or should Students and scoring use it? *(T7.2; interim: per session, paste or text/PDF, display-only)*
21. **Whiteboard:** saved with the session (and shown in the report) or discarded at the end? *(T7.1; interim: discarded)*
22. **Deleting a classroom:** delete its sessions, reports, and uploaded files too? *(T1.1; interim: yes, cascade with a clear confirm)*
23. **Upload limits:** max file size / page count; which code file extensions; HEIC photos? *(T1.3, T7.3)*
24. **Settings page:** what belongs there in v1 beyond the theme toggle? *(T0.3)*
25. **Vision model:** use the strong tier's model (if it accepts images) or a separate config entry? *(T0.6, T7.3; interim: separate `MODEL_VISION`)*
26. **Browser support:** the Web Speech API works best in Chrome/Edge. Is Chrome-only voice acceptable for v1? *(T6.1)*
