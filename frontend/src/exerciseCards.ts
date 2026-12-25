// Our own pictures for exercises of the open library, by its id: public/images/workout-guide/cards/<id>_1.webp and _2.
// From the branch assets/exercise-cards-339. Not here, so still with the library's photo: the 35 cards marked «НУЖНО ИСПРАВИТЬ» there, and
// Chin-Up, Finger_Curls, Jefferson_Squats, Cross-Body_Crunch, whose picture shows another movement;
// also not here: cards of exercises that already have our gym pictures in KettlebellExercise.tsx. No trainer has checked the technique yet:
// to take a card out of the app, remove its id from this list.
const MOVING = `
  3_4_Sit-Up Ab_Crunch_Machine Ab_Roller Advanced_Kettlebell_Windmill Alternate_Hammer_Curl Alternating_Cable_Shoulder_Press Alternating_Floor_Press
  Alternating_Hang_Clean Alternating_Renegade_Row Anti-Gravity_Press Balance_Board Ball_Leg_Curl Barbell_Ab_Rollout Barbell_Ab_Rollout_-_On_Knees
  Barbell_Full_Squat Barbell_Guillotine_Bench_Press Barbell_Hack_Squat Barbell_Incline_Shoulder_Raise Barbell_Rear_Delt_Row Barbell_Rollout_from_Bench
  Barbell_Seated_Calf_Raise Barbell_Shoulder_Press Barbell_Shrug_Behind_The_Back Barbell_Side_Split_Squat Barbell_Squat_To_A_Bench
  Barbell_Walking_Lunge Battling_Ropes Bent-Arm_Barbell_Pullover Bent_Over_Low-Pulley_Side_Lateral Bent_Over_Two-Arm_Long_Bar_Row
  Bent_Over_Two-Dumbbell_Row_With_Palms_In Bent_Press Bicycling Bicycling_Stationary Body-Up Body_Tricep_Press Bodyweight_Flyes Bodyweight_Mid_Row
  Bosu_Ball_Cable_Crunch_With_Side_Bends Bottoms-Up_Clean_From_The_Hang_Position Box_Squat_with_Chains Bradford_Rocky_Presses Butterfly
  Cable_Chest_Press Cable_Crossover Cable_Crunch Cable_Deadlifts Cable_Hammer_Curls_-_Rope_Attachment Cable_Hip_Adduction Cable_Incline_Pushdown
  Cable_Incline_Triceps_Extension Cable_Internal_Rotation Cable_Iron_Cross Cable_Judo_Flip Cable_Lying_Triceps_Extension
  Cable_One_Arm_Tricep_Extension Cable_Preacher_Curl Cable_Rear_Delt_Fly Cable_Rope_Overhead_Triceps_Extension Cable_Rope_Rear-Delt_Rows
  Cable_Russian_Twists Cable_Seated_Crunch Cable_Seated_Lateral_Raise Cable_Shoulder_Press Cable_Shrugs Cable_Wrist_Curl Calf-Machine_Shoulder_Shrug
  Calf_Press Calf_Press_On_The_Leg_Press_Machine Car_Drivers Chair_Squat Chest_And_Front_Of_Shoulder_Stretch Chest_Push_single_response
  Clean_and_Press Close-Grip_EZ-Bar_Press Close-Grip_EZ_Bar_Curl Close-Grip_Front_Lat_Pulldown Close-Grip_Standing_Barbell_Curl Cocoons
  Crunch_-_Hands_Overhead Crunch_-_Legs_On_Exercise_Ball Dip_Machine Drag_Curl Dumbbell_Bicep_Curl Dumbbell_Flyes Dumbbell_Incline_Row
  Dumbbell_Prone_Incline_Curl Dumbbell_Rear_Lunge Dumbbell_Shoulder_Press Dumbbell_Shrug Dumbbell_Side_Bend Dumbbell_Squat_To_A_Bench
  Dumbbell_Step_Ups Elevated_Back_Lunge Elevated_Cable_Rows Elliptical_Trainer External_Rotation_with_Cable Face_Pull Flat_Bench_Cable_Flyes
  Flat_Bench_Lying_Leg_Raise Frog_Sit-Ups Front_Barbell_Squat_To_A_Bench Front_Cable_Raise Front_Raise_And_Pullover Front_Squat_Clean_Grip
  Full_Range-Of-Motion_Lat_Pulldown Hack_Squat Hamstring_Stretch Handstand_Push-Ups Hanging_Pike High_Cable_Curls Incline_Barbell_Triceps_Extension
  Incline_Bench_Pull Incline_Cable_Chest_Press Incline_Cable_Flye Incline_Dumbbell_Press Incline_Hammer_Curls Incline_Push-Up_Close-Grip
  Incline_Push-Up_Medium Incline_Push-Up_Wide Isometric_Neck_Exercise_-_Sides JM_Press Jackknife_Sit-Up Jogging_Treadmill
  Knee_Hip_Raise_On_Parallel_Bars Kneeling_Cable_Crunch_With_Alternating_Oblique_Twists Kneeling_Cable_Triceps_Extension Kneeling_High_Pulley_Row
  Landmine_180s Landmine_Linear_Jammer Leg_Pull-In Leverage_Chest_Press Leverage_Deadlift Leverage_High_Row Leverage_Incline_Chest_Press
  Leverage_Iso_Row Leverage_Shoulder_Press Leverage_Shrug Low_Cable_Crossover Low_Cable_Triceps_Extension Low_Pulley_Row_To_Neck Lunge_Sprint
  Lying_Cable_Curl Lying_Cambered_Barbell_Row Lying_Close-Grip_Bar_Curl_On_High_Pulley Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head
  Lying_High_Bench_Barbell_Curl Lying_Machine_Squat Lying_T-Bar_Row Machine_Bench_Press Machine_Bicep_Curl Machine_Preacher_Curls
  Machine_Shoulder_Military_Press Machine_Triceps_Extension Narrow_Stance_Hack_Squats Narrow_Stance_Leg_Press Narrow_Stance_Squats
  Natural_Glute_Ham_Raise Neck_Press Oblique_Crunches_-_On_The_Floor One_Arm_Dumbbell_Preacher_Curl One_Arm_Floor_Press One_Arm_Lat_Pulldown
  Overhead_Cable_Curl Pallof_Press_With_Rotation Palms-Down_Dumbbell_Wrist_Curl_Over_A_Bench Palms-Down_Wrist_Curl_Over_A_Bench
  Palms-Up_Barbell_Wrist_Curl_Over_A_Bench Palms-Up_Dumbbell_Wrist_Curl_Over_A_Bench Plie_Dumbbell_Squat Power_Clean Power_Partials Preacher_Curl
  Preacher_Hammer_Dumbbell_Curl Press_Sit-Up Pull_Through Recumbent_Bike Rocking_Standing_Calf_Raise Rope_Crunch Rope_Straight-Arm_Pulldown
  Rowing_Stationary Running_Treadmill Russian_Twist Seated_Barbell_Military_Press Seated_Barbell_Twist Seated_Bent-Over_Rear_Delt_Raise
  Seated_Bent-Over_Two-Arm_Dumbbell_Triceps_Extension Seated_Cable_Shoulder_Press Seated_Calf_Raise Seated_Close-Grip_Concentration_Barbell_Curl
  Seated_Dumbbell_Inner_Biceps_Curl Seated_Dumbbell_Palms-Down_Wrist_Curl Seated_Dumbbell_Palms-Up_Wrist_Curl Seated_Flat_Bench_Leg_Pull-In
  Seated_Leg_Curl Seated_Palm-Up_Barbell_Wrist_Curl Seated_Palms-Down_Barbell_Wrist_Curl Seated_Side_Lateral_Raise Seated_Triceps_Press
  Seated_Two-Arm_Palms-Up_Low-Pulley_Wrist_Curl See-Saw_Press_Alternating_Side_Press Shotgun_Row Side_Jackknife Side_Laterals_to_Front_Raise
  Smith_Machine_Bench_Press Snatch_Pull Speed_Squats Spell_Caster Squat_Jerk Squat_with_Plate_Movers Stairmaster Standing_Alternating_Dumbbell_Press
  Standing_Barbell_Calf_Raise Standing_Barbell_Press_Behind_Neck Standing_Biceps_Cable_Curl Standing_Bradford_Press Standing_Cable_Chest_Press
  Standing_Cable_Lift Standing_Cable_Wood_Chop Standing_Concentration_Curl Standing_Dumbbell_Calf_Raise Standing_Dumbbell_Press
  Standing_Dumbbell_Straight-Arm_Front_Delt_Raise_Above_Head Standing_Dumbbell_Triceps_Extension Standing_Dumbbell_Upright_Row
  Standing_Front_Barbell_Raise_Over_Head Standing_Inner-Biceps_Curl Standing_Leg_Curl Standing_Low-Pulley_Deltoid_Raise
  Standing_Overhead_Barbell_Triceps_Extension Standing_Palms-In_Dumbbell_Press Standing_Palms-Up_Barbell_Behind_The_Back_Wrist_Curl
  Standing_Rope_Crunch Step_Mill Stiff-Legged_Barbell_Deadlift Stiff_Leg_Barbell_Good_Morning Straight-Arm_Pulldown Straight_Bar_Bench_Mid_Rows
  Straight_Raises_on_Incline_Bench Svend_Press T-Bar_Row_with_Handle Tate_Press Thigh_Abductor Thigh_Adductor Tricep_Dumbbell_Kickback
  Triceps_Overhead_Extension_with_Rope Triceps_Pushdown_-_Rope_Attachment Triceps_Pushdown_-_V-Bar_Attachment Two-Arm_Dumbbell_Preacher_Curl
  Underhand_Cable_Pulldowns Upright_Barbell_Row Upright_Cable_Row V-Bar_Pulldown V-Bar_Pullup Weighted_Jump_Squat Weighted_Sissy_Squat
  Wide-Grip_Barbell_Bench_Press Wide-Grip_Pulldown_Behind_The_Neck Wide-Grip_Standing_Barbell_Curl Wide_Stance_Barbell_Squat
  Wrist_Rotations_with_Straight_Bar Zercher_Squats Zottman_Curl Zottman_Preacher_Curl
`
const STILL = `Side_Bridge Walking_Treadmill` // held, or drawn twice the same

const phases = new Map([...MOVING.trim().split(/\s+/).map((id) => [id, 2] as const), ...STILL.split(' ').map((id) => [id, 1] as const)])

// ?v=2: phones keep a photo for a year, and the server now holds the scene still (hold_still in backend/api/library.py)
/** Both phases of a library exercise: our card, or the library's own photos. */
export function libraryPhotos(id: string): string[] {
  const n = phases.get(id)
  return n ? Array.from({ length: n }, (_, i) => `/images/workout-guide/cards/${id}_${i + 1}.webp`)
    : [0, 1].map((i) => `/api/exercise-image/${encodeURIComponent(id)}/${i}.webp?v=2`)
}
/** One picture for a list. The start of our cards is often just a standing man, their end tells the exercises apart. */
export const libraryThumb = (id: string) => libraryPhotos(id)[phases.has(id) ? phases.get(id)! - 1 : 0]
