declare module 'virtual:exercise-index' {
  /** name -> [source_id, main muscles, muscle groups, is_bodyweight, helper muscles] of the library exercises (vite.config.ts) */
  const index: Record<string, [string, string[], string[], boolean, string[]]>
  export default index
}
