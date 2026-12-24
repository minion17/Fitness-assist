// Exercises drawn as a storyboard: files <name>_1.webp, _2 … in public/images/workout-guide, one phase each.
// name -> [phases of one full cycle in the order they play, the phase that says the most in a small picture]
export const STORYBOARD: Record<string, [number[], number]> = {
  australian_pullup: [[1, 2, 3, 2], 3], band_pullup: [[1, 2, 3, 2], 2], barbell_rdl: [[1, 2], 2], bench_dip: [[1, 2], 2],
  bodyweight_squat: [[1, 2, 3, 2], 3], burpee: [[1, 2, 3], 2], close_pushup: [[1, 2], 2], crunch: [[1, 2, 3, 2], 3],
  db_rdl: [[1, 2, 3, 2], 3], decline_bench: [[1, 2], 1], feet_elevated_pushup: [[1, 2, 3, 2], 1], hammer_curl: [[1, 2], 2],
  hanging_leg_raise: [[1, 2, 3, 2], 3], incline_db_curl: [[1, 2, 3, 2], 2], jump_rope: [[1, 2], 2],
  kb_alternating_press: [[1, 2, 1, 3], 2], kb_alternating_row: [[1, 2, 1, 3], 2], kb_double_front_squat: [[1, 2, 3, 2], 3],
  kb_double_row: [[1, 2, 3, 2], 3], kb_floor_press: [[1, 2, 3, 2], 3], kb_goblet_march: [[1, 2, 1, 3], 2], kb_halo: [[1, 2, 3], 2],
  kb_jerk_v2: [[1, 2, 3, 4], 3], kb_onearm_swing: [[1, 2, 3, 2], 3], kb_overhead_triceps: [[1, 2], 1], kb_passaround: [[1, 2], 2],
  kb_pushpress: [[1, 2, 3], 3], kb_rack_carry: [[2, 3], 2], kb_rack_squat: [[1, 2], 2], kb_reverse_lunge: [[1, 2], 2],
  kb_romanian_deadlift: [[1, 2], 2], kb_seated_press: [[1, 2, 3, 2], 3], kb_singleleg_deadlift: [[1, 2, 3, 2], 3],
  kb_standing_press: [[1, 2, 3, 2], 3], kb_suitcase_carry: [[1, 2, 3], 1], kb_suitcase_deadlift: [[2, 3], 2], kb_suitcase_hold: [[3], 3],
  kb_sumo_deadlift: [[2, 3], 2], kb_thruster: [[1, 2, 1, 3], 2], kb_twohand_row: [[1, 2], 2], kb_twohand_swing: [[1, 2], 2],
  pushup_side_plank: [[1, 2, 1, 3], 3], scapular_pullup: [[1, 2], 2], seated_db_curl: [[1, 2, 3, 2], 3], superman: [[1, 2, 3, 2], 3],
  turkish_getup: [[1, 2, 3, 2], 3], wide_pushup: [[1, 2], 1],
}
