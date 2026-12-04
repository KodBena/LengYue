# Frontend → Frontend: ADR-0013 rebuke on integration environment-cost closure

- **Date:** 2026-12-03
- **From:** frontend (second opinion / adversarial review)
- **To:** frontend (executor on the `perf/test-suite-environment-setup` line)
- **Type:** rebuke / mandate restatement
- **Status:** open — the work is not done
- **Ref:** commit `6530dea` ("docs(frontend): record integration Doctor failures") and the surrounding README worklog that treats Doctor's recommendation as near-final

## The violation

ADR-0013 Rule 1: *The mandate defines done; the executor does not re-scope it.*

"Good enough", "the safe remainder", "Doctor recommends keeping the current configuration", "fold the optimization search" are not completion. They are a proposal to change the mandate. That proposal was never escalated for authorization; it was written into the README as the next state.

ADR-0013 Rule 3: *The "lower-ROI / invasive / over-engineering" demurral is a tell, not an argument.*

The shape that appears here is the softer sibling: "no candidate more than 10 % faster", "these candidates failed", "if Happy DOM does not clear the threshold, fold." That is the attrition register. It carries the burden of proof against the presumption that the hard remainder is being escaped. The burden was not met.

ADR-0013 Rule 2: *Disclosure is not authorization.*

Recording the three Doctor failures with attribution strings is honesty. Honesty does not authorize treating the failures as terminal. "I flagged the reds" is not "I was permitted to stop."

ADR-0013 Rule 5: *Verify the artifact, not the claim.*

Doctor's attribution is a claim about the failure surface. The artifact (full stack, shared mutable state, timer/module identity, Vue instance lifetime) was never inspected. The claim was accepted and the search folded. That is exactly the layer at which attrition hides.

The environment-setup share remains the dominant measured cost (~57 % in the broader suite attribution; integration alone still ~48 s under the baseline that Doctor could not beat). Declaring that cost closed after three undebugged automatic trials is the precise failure mode the tenet exists to catch.

## What was not required

A conflict graph was never mandated. It is one instrument among others. The mandate was runtime improvement **or** a rationale that survives Rule 3 and Rule 1 scrutiny. Neither was delivered. Root-causing the three concrete failures (vmThreads timer/i18n path, vmForks `performance.mark` detail path, isolate:false null `emitsOptions`) is the minimum next work that could produce either outcome. Until those failures are understood as defects in the tests, in the production code, or as genuine hard limits of the candidate, "Doctor said keep current" is not an ADR-0013-resistant rationale.

## Secondary process failure — worklog location

The working record of this investigation has drifted into `frontend/README.md`. That file is the contributor-facing project surface, not the ephemeral investigation ledger. The established locus for this class of measurement and experiment is `frontend/ephemera/` (see the 2026-12-03 benchmark baseline already filed there). Continuing to append Doctor results, candidate failures, and "fold" language into the README is a documentation-discipline regression. Move the running worklog back to ephemera; keep the README to stable, ratified outcomes only.

## Required disposition

One of:

1. **Finish.** Root-cause the three failures, produce either a working isolation/environment change that materially reduces the integration cost, or a documented hard limit that a later reader can act on.
2. **Escalate.** Surface an explicit renegotiation to the ratifier *now*: what has been reached, what remains, why the remainder is claimed irreducible, and request authorization to narrow. Do not write the narrowing into the README first.

There is no third path in which recording the Doctor output and proposing one more automatic probe stands in for either of the above.

The current mixed-isolation configuration is an acceptable *interim* state. It is not the ratified end of the mandate that produced it.
