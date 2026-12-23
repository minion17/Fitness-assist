# Program lifecycle implementation plan
Goal: make all entry points consistent and preserve the original training history.
Architecture: existing Workouts and TrainingIntentPreview form + backend verified save.
- [ ] Add regression tests for saved source-specific fields, exact gear, changed goal, cancel and explicit confirmation, onboarding results.
- [ ] Implement form navigation and prefill; keep old program intact, change only training inputs.
- [ ] Add per-program time override and optional atomic activation, with API tests for old history, selection and invalid/tampered plan.
- [ ] Run relevant frontend/backend tests, build, then check real local browser and API on isolated fake accounts.
