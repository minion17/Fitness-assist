# NEXTLY: cardio, mobility and breathing handoff

## Implementation boundaries
- No exercise technique inferred from a similar picture or generated figure. The stage is explicitly pending until a reviewed exact-key asset is provided.
- Backend journal, calorie estimates, owner permissions, strength guard and economy are unchanged. Guest browsing can inspect the descriptions and timer but cannot save.
- All original timed-complex durations and order remain. The recommendations are general low-intensity movement for adults without contraindications, not clinical rehabilitation or individualized recovery.

## Complex audit
- Зарядка 6:00: 120 s gentle march, 45 chest opening, 60 ankle mobility, 45 hip hinge, 60 open book, 30 hip 90/90. Standing to floor, low effort.
- Перед сном 5:00: 60 march, 45 chest opening, 60 open book, 45 hip 90/90, 60 ankle, 30 child's pose. Current floor → wall → floor transition is less convenient: prefer moving ankle drills before floor exercises after coach approves ordering. No sleep promises.
- Разминка 7:00: 180 march, 45 chest opening, 60 ankle, 45 hinge, 90 march. General warm-up does not substitute for the lift-specific preparation.
- Заминка 8:15: 300 progressively slower march, 60 ankle, 45 chest opening, 60 open book, 30 child's pose. No promise of preventing soreness.
- NHS [warm-up](https://www.nhs.uk/live-well/exercise/how-to-warm-up-before-exercising/), [flexibility](https://www.nhs.uk/live-well/exercise/flexibility-exercises/), [stretching after exercise](https://www.nhs.uk/live-well/exercise/how-to-stretch-after-exercising/) and AHA [warm-up/cool-down](https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/warm-up-cool-down) support general pacing; they are not trials of these exact sequences.

## Partner's animation pipeline
In `frontend/src/MovementMediaStage.tsx`, register only the exact confirmed asset key in `MOVEMENT_MEDIA`, with a reviewed source and poster or two (or more) verified frames. Example:
```ts
NEXTLY_EasyMarch: {kind:'video', src:'/images/movement/NEXTLY_EasyMarch.mp4',poster:'/images/movement/NEXTLY_EasyMarch.webp'},
NEXTLY_StandingChestOpen: {kind:'frames',frames:['/images/movement/chest-start.webp','/images/movement/chest-peak.webp'],holdMs:950},
```
Seven keys for existing routines: `NEXTLY_EasyMarch`, `NEXTLY_StandingChestOpen`, `NEXTLY_AnkleKneeWall`, `NEXTLY_StandingHipHingeMobility`, `NEXTLY_ThoracicOpenBook`, `NEXTLY_HipSwitch9090`, `Childs_Pose`.

Cardio exact asset keys: `walking_outdoor`, `running_outdoor`, `Walking_Treadmill`, `Running_Treadmill`, `Bicycling`, `Bicycling_Stationary`, `Elliptical_Trainer`, `Rowing_Stationary`, `Stairmaster`, `swimming_pool`, `stepper`, `jump_rope`, `trail`.

Pilot before scaling: one avatar, same camera and framing, unobscured support and grip, anatomically plausible trajectory, coach validation. No substitutions by nearest exercise. No audio. Reduced-motion displays only the approved first frame/video poster; failed assets return to honest placeholder; pause stops animation. SVG schematic alone is not a substitute for reviewed technique.

## Breathing
Natural 60 seconds, equal 4/4 or longer comfortable exhale 4/6 120 seconds. The single monotonic clock drives both decorative orb and mascot. Natural mode has no timed breath cue. Pause freezes both; explicit resume begins fresh inhale from previous visual amplitude. No holds, hyperventilation, cold or underwater practice, automatic starts, claims of medical efficacy or reward writes. Sources and cautions remain in app.
