# NEXTLY intent engine: implementation plan

> Work in the isolated review branch. Test first. Do not deploy or update main.

1. Add an exact-inventory option to the existing builder, without affecting its legacy callers.
2. Build a preview use case: body goal × optional strength priority × confirmed equipment × profile schedule.
   Pin exact catalog IDs for strength priorities or return an explanation. Limit the estimate to the available time.
3. Expose read-only POST /api/programs/generate/preview and the opt-in Workouts form and explicit save-as-new; preserve all existing programs and logs.
4. Test three baseline goals, recomposition, all strength priorities, absent equipment, ownership and date/time constraints.
   Verify the API with synthetic identity and catalog, then run frontend build and targeted tests.
5. Next integration: save versioned program and use real workout events for load updates. Do not reuse day IDs for renamed exercises.
