# Training quality and calibration Implementation Plan

> **For agentic workers:** Work test-first; implement directly in the isolated NEXTLY candidate. Do not deploy to production.

**Goal:** Validate generated adaptive programs before returning them and make an unknown working weight an explicit calibration state rather than a zero in the journal.

**Architecture:** Add pure quality audit, then call it at both adaptive generator exits; distinguish invalid internal prescriptions from explainable limitations. Show quality and calibration in preview and preserve the exercise note in saved workout. Reject blank external weight in the adaptive workout and do not infer progression from external zero records. Existing saved workouts and static programs remain unchanged.

**Tech Stack:** Python/FastAPI, React/TypeScript, PostgreSQL, pytest, Vitest.

**Evidence:** docs/adaptive-training-evidence.md; conservative engineering gates are not clinical validation.

## Review focus
- Duplicate role and equipment-incompatible exercise cannot pass as a valid plan.
- Required strength movement must survive trimming; no target-derived or nonexistent added load.
- Short home plan without a pull is labeled as limited (not silently labeled balanced).
- Unknown external load stays unset; recorded 0 is not a valid external working-weight baseline.
- Calendar adjacency and volume displayed over actual rotation, not falsely per week.
- Multiple hard sessions/declining performance and completed target should trigger strategy review, not automatic progression.

## Steps
- [x] Red tests for opaque duplication, missing anchor, incompatible inventory, unreasonable prescribed load, missing role and calibration.
- [x] Implement audit and gate at both generator returns; adjust short-day role order.
- [x] Red tests for external zero feedback and repeated hard sessions, implement calibrated advice.
- [x] Red UI tests for preview quality/calibration and adaptive workout's explicit weight requirement; implement using saved notes and visible input.
- [ ] Run synthetic API matrix, browser preview, regression and build. Save local checkpoint and report remaining work.
