# NEXTLY adaptive training policy: evidence and acceptance (2026-12-22)

This is a product rule set, not a scientifically validated program. Observational
surveys, trial data, coaching choices and software tests answer different questions.
The policy targets generally healthy adults; it does not prescribe rehabilitation.
No promised kg, body-weight change or date of goal attainment.

## Source → product rule → limitation → test
- [ACSM 2026](https://pubmed.ncbi.nlm.nih.gov/41843416/) reviewed 137 systematic
  reviews, >30,000 participants; higher loads favored strength; higher weekly
  volume favored hypertrophy, without a requirement for failure. **Policy:**
  repeat a small core of movement patterns, start with 2–3 RIR, two work sets
  for beginners; 10 total sets per beginner session is our conservative starter
  cap, NOT an empirically established optimal dose. More advanced initial
  sessions can use three work sets. Test unknown push-up capacity, use loaded
  variant if available and keep one movement per role; do not turn an absence
  of equipment into unrelated exercises.
- [Ramos-Campo 2024](https://pubmed.ncbi.nlm.nih.gov/38595233/), 14 studies/392
  participants: full body vs split with volume equated no clear differences.
  **Policy:** 2–3 full-body sessions, 4 upper/lower by default; strength focus
  takes priority over split. Calendar-aware rotating schedules require interpreting
  volume over actual calendar time, not assuming each full rotation is one week.
- [Schoenfeld 2019](https://pubmed.ncbi.nlm.nih.gov/30153194/), 34 trained men,
  8 weeks: higher volume increased some hypertrophy measures; no between-group
  strength advantage. Do not prescribe advanced volume to beginners. Future
  volume changes need attendance, recovery, actual RIR and training history.
- [Lopez 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC9285060/) meta-analysis:
  resistance exercise combined with caloric restriction improved fat mass in
  overweight/obese groups. [Longland 2016](https://pubmed.ncbi.nlm.nih.gov/26817506/)
  proof of principle for recomposition, not a universal diet/activity prescription.
  **Policy:** no random circuits, no mandatory 45-second rests, no fat-loss
  forecast solely from exercise selection. Nutrition is distinct from lifting plan.
- [Bickel 2011](https://pubmed.ncbi.nlm.nih.gov/21131862/) lower maintenance dose
  retained some adaptations, especially in young adults. **Policy:** 2 work
  sets by default; avoid automatic weight increases and arbitrary unloaded
  substitutions. Study does not establish a universal 2-set prescription.
- [Sex/relative hypertrophy 2025](https://pubmed.ncbi.nlm.nih.gov/40028215/),
  [machines/free weights 2023](https://pubmed.ncbi.nlm.nih.gov/37582807/),
  [squat/hip thrust 2023](https://pubmed.ncbi.nlm.nih.gov/37877099/):
  relative hypertrophy comparable by sex, equipment modalities viable, hip
  extension has distinct coverage. **Policy:** choose from actual gear and
  goals, not sex stereotypes; one knee and one hip role, push and pull;
  distinguish direct hamstring work from hip extension. Exact catalog metadata
  can still be wrong: role table uses verified source IDs.
- [Kettlebell 2012](https://pubmed.ncbi.nlm.nih.gov/22580981/) small swing trial,
  not proof of our full-body program. **Policy:** retain squat, hip, press, row
  roles with available single kettlebell; no assumption of pairs, no automatic
  ballistic exercise for novices. [Push-up 2017](https://pubmed.ncbi.nlm.nih.gov/29541130/)
  shows load-adjusted push-ups can increase strength/size, not a test of wall to
  floor timing. Wall-level start and progression are coaching heuristics.
- [Pull-up 2003](https://pubmed.ncbi.nlm.nih.gov/12659476/) supports relative
  strength relevance; [advanced climbers 2024](https://pubmed.ncbi.nlm.nih.gov/38247962/)
  shows specificity of targeted practice, not direct streetlifting evidence.
  **Policy:** practice the target, assistance setup logged, not guessing extra
  weight. Avoid multiple variants of pushups in a streetlifting session.
- [Powerlifting minimum dose 2021](https://pubmed.ncbi.nlm.nih.gov/34527944/)
  and [practice survey 2026](https://pubmed.ncbi.nlm.nih.gov/41166696/): support
  specific movement practice and heavier work; survey describes real practice,
  not optimal frequency. [Helms 2018](https://pubmed.ncbi.nlm.nih.gov/29628895/)
  both RPE- and percentage-based groups improved. [Zourdos 2016](https://pubmed.ncbi.nlm.nih.gov/26332783/)
  shows ordering can matter in trained powerlifters. **Policy:** separate heavy,
  lighter technique, volume exposures; explicit roles for accessories. Starting
  estimate uses Epley (1 + reps/30), only 1–10 recorded reps, cap below previously
  reported load where a confirmed step permits, round down to confirmed step. 70%/60%/65% novice and
  80%/62%/70% trained are conservative provisional engineering defaults, not
  scientifically validated RPE prescriptions; check actual effort each session.
  A non-maximal reported set yields an uncertain estimate. The goal weight
  never determines starting weight. No final 1RM prediction.
- Progression https://pubmed.ncbi.nlm.nih.gov/36199287/: reps or weight can
  be progressed; exact two-session rules, plate increments and exercise progressions
  are engineering decisions to be evaluated; no automatic increase after poor
  completion and no inferred plates.

## Regressions
Tests compare actual exercises, set caps, roles, units, equipment and saved
workout history, not just HTTP success. The ten persona tests are synthetic;
they cannot establish training effectiveness. Review trainer feedback and
actual workout outcomes before making efficacy claims.

## Remaining work before release
- Verify previous load, effort and available adjustable resistance for every
  supported exercise, not only barbell anchors; support a continuous calibrated
  bodyweight difficulty ladder (wall/high support/low support/floor).
- Initial time estimates now include six additional minutes per primary barbell movement and bilateral work where explicitly noted; the saved UI reuses the same server estimate. Validate these durations against real workouts. Assess actual
  calendar weekly volume including rotation schedules, and direct vs indirect
  sets. Validate tolerable volume and recovery, especially advanced trainees.
- Specific accessory selection based on individual sticking point requires
  relevant input and human validation, not guesses from exercise names.
- Audit static stock programs and the separate legacy quick-pick route. This
  policy is currently the adaptive-program preview entrypoint only.

## Independent program quality gate (2026-12-22)

Generated plans validate catalog identity, confirmed equipment, role duplication, selected day count, sets/reps/rest, time with warm-up, and any prescribed weight against the reported prior set. A duplicate optional slot may be removed; a missing priority or impossible load blocks preview. Coverage gaps and adjacent calendar loading are explicitly disclosed. Set counts describe a rotation, not exact per-muscle weekly dose. Unknown weights stay empty, and a real external working weight must be entered before saving a set; a historical zero is not a progression baseline. Repeated hard sessions advise lower load/volume; three comparable stalled sessions prompt review if growth is the goal. Weekly/flexible, 2/2 and 7/7 use separate comparison-gap policies (10, 11, 18 days exclusive): these are calendar allowances, not scientifically derived recovery thresholds. Reached strength targets prefill the actual completed result for a new plan without guessing the next goal. All remain testable initial product heuristics; clinical or sports-performance outcome validation is still required.

### Stock plans and old questionnaire entry (2026-12-22)
The static catalogue is distinct from the adaptive cycle. Revised beginner gym,
home, kettlebell, machine and assisted-pull-up plans use repeated manageable
movement roles, reserve effort and an explicit equipment boundary. The PPL split
uses a loadable vertical pull in place of a mandatory strict pull-up quota and a
different accessory role instead of duplicating the row. These sets, reps and
rest intervals are conservative product prescriptions, not proven optimal
protocols. Repeating movements supports tracking, not a guarantee of improvement.

All seven revised stock programmes retain names, programme IDs and day IDs.
The seed matches the exact former built-in prescription, refuses modified/private
programmes, and defers updates while a workout is open. Past journal exercise IDs
and set records remain independent of the plan. The old direct generator now uses
the same audited role-based builder; the current UI exposes just the adaptive
entry rather than two competing generators. A legacy questionnaire is not evidence
of rack, dips bars or distinct machines. No automatic prescription for reported
injury or a minor. An exact static schedule and time limit are required to
recommend a stock programme; otherwise the compatible adaptive entry is available.

### Single-lift specializations, support geometry and calendar
The new single-lift microcycles retain the actual target as the first movement on
two distinct exposures. For bench and squat, the second exposure uses more reps
at a lower provisional load; for deadlift, a lighter technical exposure avoids
an extra hinge or unsupported bent-over row on the same day. Four-day cycles
alternate priority-region and complementary-region sessions. Two-day cycles
preserve whole-body support as time and equipment allow; three days separate
the main exposures with complementary work. The extra accessory effort target
is deliberately conservative (3–4 RIR), particularly for limited time/unknown
recovery. These are programming choices derived from specificity, workload
management and progressive loading, not evidence of an optimal individual split.
If the confirmed equipment cannot supply compatible support, the plan discloses
the gap. A secondary focus only adds optional roles after the priority roles.

Calendar suggestions for flexible 2/3/4-session schedules now use an anchored
seven-day pattern rather than repeating every two days indefinitely. The app
shows two upcoming seven-day windows of movement-role sets and planned sessions,
not an inferred weekly muscle-volume number. For 7/7, an inactive week is shown
as such rather than averaging it into an imaginary weekly split. Missed slots
do not close the next workout. A calendar remains a suggestion, not a measure
of physiological readiness.

Bodyweight experience is not evidence of capacity. Strict pull-ups, dips and
floor push-ups are checked against a reported capacity; wall and incline push-up
benchmarks are different variants and cannot be converted into floor reps.
Record distance from wall or support height in centimetres for comparable sets.
Two recent easy sessions at the same geometry suggest a small increase in
difficulty, but do not assign a harder variant or guarantee floor repetitions.
The user confirms the actual next variant and working reps in the existing
intake. Support geometry and band labels are not compared as general strength
PRs. Keep exact logs; no new database column is needed for the setup label.

### Saving and integration
The current client saves a server-returned generation request together with the
displayed preview. The server recomputes the prescription from the current
profile, confirmed equipment, benchmarks, target, and schedule. If the submitted
sets, weights, days or strength target differ, it refuses the changed preview
and asks to regenerate. The generated programme records its rule version,
request, starting experience and quality findings. An old client without the
request is kept compatible but marked legacy/unverified, not scientifically
checked. A reviewed block is regenerated from its own journal and linked to its
source; repeated saves are idempotent. These checks prevent client-side
alterations and accidental cross-programme context changes, not inaccurate
self-reported data. The Telegram reminder uses the adaptive schedule and the same
time estimate as the app; it no longer claims all weights are already known.

A deliberate maintaining-form plan without a separate strength goal now keeps
successful comparable loads/reps rather than automatically seeking increases.
A user who maintains body mass but explicitly seeks a stronger lift retains
strength progression. This decision uses the saved program request, not whatever
goal happens to be in the current profile. Short sessions reduce optional work
before refusing the request; the engine never invents shorter rests or silently
erases required priority movements. One-to-two-set short sessions are a
conservative capacity/time trade-off, not an assertion of optimal growth.
Training and nutrition goals are separate controls; selecting a new exercise
goal does not secretly change the user's calorie norm.

Final live-browser quality check caught an additional integration bug: the initial
feedback on a day without logs was clearing the already-calculated starting
weight. The server now distinguishes a prescribed positive starter from an
unknown or invalid logged weight. Initial calculated weight remains in the
player; stale, incomplete or zero-weight external-load records still prompt
recalibration rather than blindly carrying over a number.
