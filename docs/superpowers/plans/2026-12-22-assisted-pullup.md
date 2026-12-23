# Assisted pull-up progression
Goal: compare only identical band and attachment setups, offer reduced help after two easy sessions, never treat band tension as added kilograms. Keep older logs readable and don't infer missing help.
1. Failing core tests: two same setups, changed setup, missing aid, hard set, stale record. Then implement separate advice.
2. Failing journal/API test: actual band label persists, non-band exercises reject it, band logs don't create weight PR. Add nullable column and expose feedback on the existing day endpoint.
3. Failing player test: band setup replaces kg entry, goes into journal. Carry source_id through plan and alternatives, show prior setup, respect user edits.
4. Verify real isolated PostgreSQL API, all frontend tests, build and backend suite on test DB. Preserve previous branch and don't deploy.
Evidence: ACSM 2026 progression/specificity (PMC12965823); Piper et al. acute effect of band setup, https://www.strengthandconditioning.org/jasc-31-3/3828-original-scientific-research-study-the-effects-of-elastic-band-assistance-during-pull-ups. Two easy sessions and 7-day threshold are conservative product decisions, not a validated pull-up protocol.

Additional milestone: "Первое подтягивание" targets the distinct catalog exercise Pullups, one repetition at zero added weight. The assisted slot stays in the prescription; explicitly try one strict rep after warm-up or restore the original slot. The milestone is awarded only in a completed workout log, and never from assisted reps. A new goal requires user choice, preserving the old plan.
Verification: 299 frontend tests and build passed; 286 backend tests passed, two failures reproduced on dcf54d9 (case-insensitive habit duplicate; typo search "творг" on isolated PG). Targeted journal/feedback tests passed. The local UI verified band entry, one-rep trial and return without recording a fictitious result.
