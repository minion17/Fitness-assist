# NEXTLY: review completed training block

Base: Mac-only local commit 6318049, inspected December 22.
A next-block proposal must use the actual journal, not previous benchmark inputs.
Continue the same program structure as a separate new program only after the person reviews it.
The other option is a new goal through the existing adaptive intake; upon a verified
target milestone prompt for the next goal instead of silently carrying that target forward.
No changes to previous program or log. Keep equipment, exercise IDs, work/light day structure and schedule.
Never assume a bodyweight exercise has external load. Non-bodyweight zero is ambiguous.
Compare only complete, same-numbered positive rep sets, uniform weight and same assistance setup,
on distinct dates; report more weight at no fewer reps, or more reps at same weight, without strength forecasts.
Recent partial, stale, ambiguous, mismatched or timed records cannot prescribe higher weights.
Repeated hard sessions suggest fewer sets for the next block, if verified and recent.
Use the existing decide() rules for per-exercise progression; never add weight independently of them.

## Steps
1. Test pure review_item and block_draft with data shaped like the current ORM export.
2. Implement the read-only review logic and tests.
3. On Mac integrate GET /api/programs/{id}/block-review restricted to owned adaptive
   plans, using real completed logs, cycle progress, reached target, time zone. Exclude future logs.
   Return a typed draft if complete and no reached target, with journal evidence; no write on GET.
4. Training screen: completed block or reached target shows review and reasons; save the
   reviewed draft via existing create-program action (new ID) or start new goal.
5. Test authorization, completion, early target, new copy and history preservation;
   frontend UI, full suites, build, actual browser QA in synthetic profile. Commit only in isolated checkout.

## Calendar boundary
Persist optional not_before through existing schedule JSON and retain it when rescheduling. Clamp suggested dates to it; previous block's last workout sets the earliest next date (weekly next day, rotating/flexible at least one calendar day off). Legacy programs inherit valid matching questionnaire weekdays, otherwise use flexible schedule. This does not prevent manually recording a workout.
