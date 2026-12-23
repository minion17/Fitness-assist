# Training intake implementation
1. Pin differences between otherwise identical low/high bench results, SBD per-movement baselines, and unknown vs zero at the core; add a profile round-trip/API test.
2. Add one validated nullable profile field and reuse its payload contract for preview. Preserve it when older clients omit it.
3. Add conditional shared input control, mount before the summary and in Programs; persist onboarding values and prefill confirmed gear only. Pass initial prescriptions through preview into saved program and ensure later journal feedback takes precedence.
4. Test branching, zero/unknown, preview/save, and build the local app; no production deploy.
