# NEXTLY v4: explicitly reported external load and current strength volume

## What changes

Optional fields in the personalized strength intake (not the mandatory general
questionnaire): number of **hard** running, combat-sport, other sport sessions or
physically demanding work shifts per typical active week; recent strength days;
total working sets (excluding warm-up) in a typical active week. Blank is
unknown, zero is an explicit answer. Previous strength sessions mean sessions
the new plan will replace, not an additional parallel strength program.

The server validates these inputs and returns them in `training_request`.
The verified save recomputes the same prescription, refuses mismatched days,
and stores the confirmed intake on the profile and program context. Older
requests without these fields use the unchanged engine. No inference from
activity level, employment, body mass, sex, or any other personal/health data.

Policy (not a clinical equation):
- At two or more reported hard external sessions/shifts per week, reduce one
  set at each relevant movement. For running alone, target only lower-body
  roles; for mixed/combat/work/other load, the product has insufficient
  muscle-specific information, so reduce across the plan.
- Preserve all planned movements and rest intervals, priority exposures,
  repetitions and estimated working weights (truncate arrays to match sets).
  Priority floor = two base sets, all other movements at least one set;
  existing lower prescriptions remain unchanged. Phase policy can still
  lighten those sets on calibration/review rounds.
- If recent working-set count is supplied, cap the base active rotation at
  the previous reported total where possible, reducing optional sets before
  priority sets. Never raise volume based on a large reported count. When
  the practical floor cannot fit, explicitly disclose the remaining difference.
  If only recent frequency is known and planned frequency exceeds it,
  conservatively trim optional sets and state the change; no invented volume.
- Re-run independent equipment/priority/duration/coverage audit, recalculate
  duration and calendar projected volume. The user chooses whether to
  accept the plan. Existing phase/adaptation rules remain intact.

The threshold of two and one-set reduction are intentionally conservative
product heuristics, not published dose limits. A rotating schedule may mean a
strength rotation differs from a calendar week; the history comparison is
to a typical active rotation, not a rolling-seven-day physiological measure.
Reported days overlap; their sum is not assumed to be distinct days.
No estimate of individual fatigue, medical readiness, injury risk or
performance guaranteed. The engine cannot see timestamps/intensity/duration
of other activities, and does not prescribe those activities. Re-enter
changed workloads when generating a new plan; athlete-specific concurrent
calendar optimization and validation by a sports professional remain future
work.

## Scientific rationale (primary studies, limited populations)

- Jones et al., *Performance and Endocrine Responses to Differing Ratios of
  Concurrent Strength and Endurance Training* (2016):
  https://pubmed.ncbi.nlm.nih.gov/26907840/ — 30 resistance-trained men, 6
  weeks; the higher endurance ratio impaired lower-body strength gains,
  unlike the lower-endurance ratio. This supports sensitivity to concurrent
  endurance amount; it does not establish NEXTLY's two-session threshold.
- Rønnestad et al., *High volume of endurance training impairs adaptations to
  12 weeks of strength training in well-trained endurance athletes* (2012):
  https://pubmed.ncbi.nlm.nih.gov/21833484/ — high-volume endurance alongside
  strength attenuated thigh hypertrophy, strength and early force development
  relative to strength-only comparison; not a boxing or work-shift study.
- *Muscle Hypertrophy Response Is Affected by Previous Resistance Training
  Volume in Trained Individuals* (2022):
  https://pubmed.ncbi.nlm.nih.gov/32108724/ — within-subject 16-person trial;
  individualized leg-set volume based on previous logs outperformed a fixed
  22-set weekly prescription for vastus lateralis CSA over 8 weeks. It
  supports considering training history but not extrapolating a universal
  percentage increase or whole-body dose from one muscle group.
- *Training volume increases or maintenance based on previous volume: the
  effects on muscular adaptations in trained males* (2025):
  https://pubmed.ncbi.nlm.nih.gov/39665246/ — an eight-week lower-body study
  comparing maintenance, +30% and +60% previous volume. All groups improved;
  no group difference in muscle size, and maintenance had better squat
  strength overall. This argues against automatic volume escalation.
- Counterexample: *The Effect of Two Different Concurrent Training Programs
  on Strength and Power Gains in Highly-Trained Individuals* (2018):
  https://pubmed.ncbi.nlm.nih.gov/29769816/ — 16 highly trained hockey/rugby
  athletes gained squat strength under both HIIT and longer moderate
  endurance after resistance work. Concurrent training is not inherently
  detrimental; effect depends on population, dose, and scheduling.

No cited trial validates these exact app heuristics or generalizes them to
all sports, ages, sexes, or physically demanding occupations.
