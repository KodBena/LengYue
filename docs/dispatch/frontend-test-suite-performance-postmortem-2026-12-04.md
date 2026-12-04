# Frontend test-suite performance effort — post-hoc review and audit input

- **Date:** 2026-12-04
- **Status:** factual retrospective for an independent audit; not an audit verdict, ADR, or authorization to narrow any remaining work
- **Scope:** the Vitest measurement and optimization effort beginning with PR #517 and consolidated into `main` by PR #521

## Summary

This began as a performance investigation, not a test-reliability project. It became both because the candidate execution modes exposed resource-lifetime defects and an incompatibility in Vitest's jsdom VM environment. The eventual speedup came from a measured, project-specific execution matrix—not from disabling isolation globally—and from first making the test suite's hidden ownership and host-capability assumptions explicit.

The central failure was not that one test runner was slow. The suite contained resources whose lifetimes were not represented by their owners, while the investigation initially treated runner attribution and incomplete exception traces as diagnoses. There was also an execution-integrity lapse: a failed candidate search was briefly treated as grounds to fold the remaining mandate, and transient investigation notes were placed in the contributor README. Those are the main subjects for audit.

## What happened

### Measurement and baseline — 2026-12-03

The effort began immediately after [PR #517](https://github.com/KodBena/LengYue/pull/517) merged at 14:44 UTC. It added the local-only `npm run perf:test-suite` harness, a machine-readable per-module report, and no CI/runtime configuration changes. The first corrected-harness baseline ran 303 modules / 3,693 tests in 92.634 seconds. The reporter attributed 155.91 module-seconds to environment setup (66.9% of summed module-phase time). Those are overlapping per-module totals, **not** 155.91 seconds of wall time and not a prediction of removable wall time.

The first reporter implementation itself violated Vitest's loader contract: it exported an object where Vitest expected a constructible reporter. [PR #518](https://github.com/KodBena/LengYue/pull/518) corrected this with a TypeScript class implementing Vitest's `Reporter` interface and included it in strict typechecking. The initial environment analysis also read the project default as the effective environment, overlooking per-file environment directives; that attribution was corrected. Project-selective benchmark invocation and a shared closed project-name vocabulary were added later so independent project wall times could be measured without ambiguous selectors or duplicated configuration.

### Optimization and root-cause work — 2026-12-03 to 2026-12-04

[PR #519](https://github.com/KodBena/LengYue/pull/519) introduced three disjoint projects—`unit-node`, `integration`, and `e2e-node`—and separated test subject from host environment. Most unit tests moved to Node; integration tests retained jsdom where they needed browser/DOM contracts. Renderless Vue tests were moved to a typed in-memory renderer using Vue's public `createRenderer`, not a fake DOM.

The isolation experiments were project-scoped. The unit project passed two shuffled-order validations with `isolate: false` and measured 9.63 s isolated versus 4.74 s shared-state. That override was kept **only** on `unit-node`. Integration-wide `isolate: false` failed (the supplied full candidate run reported 6 failed files / 29 failed tests) and was rejected. For integration, isolated `threads` measured 48.45 s versus 11.93 s for `vmThreads`; `vmForks` measured 12.21 s. The selected `vmThreads` configuration retained per-file isolation.

The failed VM candidate traces led to three different findings, which must not be conflated:

1. **A real service-lifetime defect.** `SyncService.connect()` returned `void`, discarded watcher stop handles, and owned a debounce timer outside Vue's effect scope. Unmounting the renderless Vue host could stop Vue watchers but could not cancel that timer. The service now returns a typed `SyncServiceConnection` with idempotent disposal; the production owner and test fixtures retain and dispose it. This matches the observed timer / `sendSync` / Vue-I18n failure path, although Vitest's test-file attribution did not prove which test scheduled the timer.
2. **A separate real component-fixture leak.** The DebugMenu helper returned a mounted `VueWrapper` without ensuring unmount. Teardown mutated watched store state while the component could still be live. The fixture became callback-scoped and unmounts in `finally`. This was a real ownership defect, but it was **not** the cause of the VM's missing `performance.mark` capability.
3. **A VM host-capability defect.** A focused reproducer showed `TypeError: performance.mark is not a function` in Vitest 5.1.2's jsdom VM context. The VM setup returned the JSDOM internal context without the Node `performance` object that the ordinary jsdom setup retained. Three assertions passing alongside one unhandled error was not a green run. The correction was a typed best-effort User Timing boundary with `recorded | unavailable | failed` results: optional telemetry can no longer abort the interaction path. Focused reproductions for both VM pools were then added to frontend PR CI.

The final matrix was: `unit-node` on Node with its separately validated `isolate: false` override; `integration` on jsdom / `vmThreads` with `isolate: true`; and `e2e-node` on Node / `threads` with `isolate: true`. Root defaults remained `threads` and `isolate: true`.

### Acceptance and consolidation

The provenance-grade full-suite run on clean source revision `b2a9fd153983c9e3e0b829536cede2d47e4b5b35` completed in 20.49 s process wall time: 303 files passed / 3 skipped; 3,706 tests passed / 8 skipped; zero unhandled errors, collection errors, flaky tests, or retries. The immediately preceding mixed-configuration run was reported at 55.86 s, making the new run 63.3% lower in that one-run comparison. That percentage is **not** a controlled attribution to one change: the configuration, environment split, and lifetime/capability fixes all changed, and the earlier run did not preserve its exact source SHA or raw JSON. The Doctor comparisons above are the stronger project-scoped evidence.

After the remaining TreeWidget cleanup, the user supplied another full-suite summary with the same pass/skip counts and 16.99 s wall time; the excerpt did not include a source SHA, so it is corroborating output rather than revision-attested evidence. Static CI checks typecheck, lint, and build; it does not replace the maintainer-run full-suite runtime gate. PR #519's CI additionally runs the two focused VM reproductions.

The later [PR #521](https://github.com/KodBena/LengYue/pull/521) consolidated the performance branch and the follow-up fixture cleanup into `main`. Its merge commit is `74846a3c46572eb00568f591df3c031a2ec2a64a`, with the prior `main` documentation commit and feature-branch head as its two parents. The follow-up made TreeWidget wrapper unmount, workspace reset, mock restoration, and render-environment-stub restoration unconditional; the stubs restore only the global property descriptors they installed.

One identified item remains outside that final cleanup: `useNodePositionHashes` has pending fills whose lifetime was found not to be bound fully to board/workspace reset. It was recorded as a plausible shared-state contaminant, not proven as the cause of a specific runner exception, and it was **not** repaired by PR #521. The integration `isolate: false` candidate also remains rejected; the final green configured suite does not validate that rejected mode.

## What went wrong

- **Ownership was implicit where it needed to be represented.** A Vue scope was mistaken for ownership of a non-Vue timer; a mounted wrapper escaped the fixture that created it; test stubs changed globals without restoring their prior descriptors; and an async cache fill could outlive the board/workspace state it referred to. These are one defect class: work or state can survive its declared owner. The service connection, callback-scoped wrapper fixture, and descriptor-aware restoration are structural corrections, not just symptom suppression.
- **Failure attribution was mistaken for root cause.** Doctor's file attribution and abbreviated traces suggested plausible owners, but the missing exception header concealed the actual VM capability mismatch. The wrapper leak and SyncService timer were genuine defects, yet neither alone explained the direct `performance.mark` failure. The changing `emitsOptions` attribution likewise did not establish a confirmed cause. The full exception and a focused reproducer were decisive.
- **The measurement instrument needed its own contract review.** Reporter construction, effective per-file environment attribution, project selection, and the distinction between parallel phase sums and wall time all required correction. Some intermediate full-suite readings (notably 65.05 s and 55.86 s) lack the immutable source/report provenance needed for a strict paired comparison.
- **The mandate was nearly narrowed by the executor.** A Doctor recommendation to retain the current configuration was briefly treated as a stopping verdict, and a proposal to fold the remaining search was put in the README without authorization. The rebuke correctly required either finishing the ratified work or escalating an explicit renegotiation. The experiment chronology was moved to `frontend/ephemera/`; the README was returned to stable contributor guidance.
- **Branch provenance also failed once during the follow-up.** The cleanup branch was initially pointed at current `main` instead of the exact requested PR #519 head. The mismatch was caught and corrected before the repair commit. Branch creation must verify the requested immutable starting SHA and merge base before any file edit.

## Audit questions and prevention targets

This note does not legislate a new ADR. The audit should examine the actual current texts of [ADR-0000](../adr/0000-the-alpha-and-the-omega-type-driven-design.md), [ADR-0012](../adr/0012-compositional-and-structural-hygiene.md), [ADR-0009](../adr/0009-performance-investigation-discipline.md), [ADR-0013](../adr/0013-execution-integrity.md), [ADR-0014](../adr/0014-executor-second-opinion.md), and [ADR-0015](../adr/0015-verification-substrate-discipline.md), and answer:

1. **Resource ownership:** What type/API makes a resource's lifetime explicit at acquisition? Consider watchers, timers, mounted wrappers, global descriptors, pending async work, and worker/VM capabilities. Which resource factories should return a disposal capability, and which fixtures should be callback-bracketed so the resource cannot escape?
2. **Enforcement surface:** Which obligations remain review-only when they could be enforced at construction, typecheck, test, or CI time? In particular, should test-fixture teardown order and exact restoration of helper-installed global state have reusable typed/mechanical gates?
3. **Failure diagnosis:** Should a candidate failure be considered classified only after the full exception, stack, originating resource, and a focused reproduction are captured? How should runner attribution be represented—as a location clue, never as causal proof?
4. **Performance evidence:** Require each candidate result to identify the exact source SHA, clean/dirty state, command, project, pool, isolation, host/runtime, and raw report. Keep wall time separate from parallel module-phase sums; distinguish controlled per-project results from one-run suite comparisons.
5. **Mandate and owed-work accounting:** How is every known defect dispositioned as fixed or filed, and how is completion checked against the accepted scope? A disclosed backlog item is still owed work unless the ratifier authorizes the cut. Worklogs belong in the investigation record, not a contributor README.
6. **Residual proof:** Independently assess the pending `useNodePositionHashes` fill lifetime and whether any other test-owned resources can outlive a file/workspace. Do not infer that the accepted `vmThreads` configuration proves the rejected integration shared-state candidate safe.

The audit should determine whether these are already enforceable consequences of the existing ADRs whose enforcement surfaces were not applied, or whether a genuine uncovered class remains. Only that audit can justify a new ADR. If it does, the new rule should name the defect class and the mechanism that prevents recurrence, rather than restating an aspiration already present in the corpus.

## Evidence index

- [PR #517 — per-file Vitest benchmark](https://github.com/KodBena/LengYue/pull/517)
- [PR #518 — reporter contract correction](https://github.com/KodBena/LengYue/pull/518)
- [PR #519 — Node-first matrix and isolated project pools](https://github.com/KodBena/LengYue/pull/519)
- [PR #521 — consolidation and TreeWidget cleanup](https://github.com/KodBena/LengYue/pull/521)
- [Benchmark baseline analysis](../../frontend/ephemera/test-suite-benchmark-baseline-2026-12-03.md)
- [Chronological performance worklog](../../frontend/ephemera/test-suite-performance-worklog.md)
- [ADR-0013 rebuke](frontend-to-frontend-adr0013-rebuke-integration-env-cost-2026-12-03.md)
- [ADR-0013 implementation response](frontend-to-frontend-adr0013-response-integration-env-cost-2026-12-04.md)
- [Full-suite stdout and raw report at tested source revision](https://github.com/KodBena/LengYue/tree/b28fe95de76c3fce3d9cdeadcd2c98063f280295/frontend/ephemera)


## Addendum — executive question and engineer answer: why did this persist?

**Q (Executive).** Given the codebase's structural-hygiene work—especially ADR-0000, ADR-0011, and ADR-0012—and the creed that the right thing should be done right from the very start, how could this class of defect remain in the codebase for so long? Why did those laws not prevent it?

**A (Engineer).** The laws were not absent. The failure was that their *coverage and enforcement did not reach this class of existing test and service infrastructure*. We had a strong design creed, but we had not made resource lifetime a universally enforced construction contract, had not retrofitted the existing tree, and did not recognize the separate symptoms as instances of one defect class soon enough to trigger ADR-0011's mechanism requirement.

There are five parts to that answer.

1. **The structural law expressly did not retrofit the existing tree.** ADR-0012's scope is all *new* structure and says explicitly that it mandates *no retroactive sweep*; remediation of existing code is left to a project's separate roadmap. Its provenance also describes the original problem as a right idea applied once and not propagated. That is an honest boundary, but it means the creed did not, by itself, certify the pre-existing test harness, fixtures, or services as structurally sound. The present record establishes when these defects were discovered, not the first commit in which each was introduced; I cannot responsibly claim their exact age without a source-history audit.

2. **The relevant structural principle existed, but its enforcement surface was review-only.** ADR-0012 P2 already asks whether derived state is owned by an object sharing its lifetime. That is very close to the right question here. But P2 declares its design-time enforcement as review-only. P5's distinction between root-cause removal and a band-aid is also review-only. ADR-0000 is candid that the act of asking its two questions is review-only; the answers become strong only when they are translated into types and mechanisms. ADR-0011 explains why this matters: review-only rules decay unless recurrence is converted into a class-wide mechanism. In this case the law described the right shape, but no gate required every resource acquisition to demonstrate its owner and disposal path.

3. **We had an incomplete model of what an owner owns.** The working assumption treated a Vue effect scope as if it represented the complete lifetime of the work initiated by a service. It did not own a timer scheduled directly by that service. A fixture helper returned a mounted wrapper without making teardown inseparable from use. A global-stub helper removed names it had installed but did not preserve and restore the exact prior property descriptors. Pending asynchronous cache work was also found to need a board/workspace lifetime boundary. These are different APIs, but the common class is the same: **an effect, resource, or state mutation can outlive the owner whose lifetime is supposed to bound it**. A typed `connect(): void` can still hide an unowned timer; a correctly typed `VueWrapper` can still escape without being unmounted. TypeScript cannot infer an ownership contract that the API does not express.

4. **We classified symptoms before identifying the common class.** The runner attributed failures to different test files and produced abbreviated traces. We initially reasoned about the reported location or the most visible framework call instead of first obtaining the complete exception and tracing the resource to its actual owner. The missing `performance.mark` method was a separate Vitest/jsdom VM host-capability defect; it should not be folded into the resource-lifetime diagnosis. The service timer and unmounted component were real defects, but neither was the explanation for that VM API failure. Because these cases looked unrelated at the symptom level, we did not promptly apply ADR-0008's class-level substitution discipline and ADR-0011 Rule 4's requirement that a net quantify over the class rather than enumerate instances.

5. **The existing test gate proved assertions, not fixture reclamation.** A passing test file demonstrated that its assertions held; it did not demonstrate that every timer, watcher, mounted component, stubbed global, or pending asynchronous operation had been reclaimed before the next owner began. Ordinary per-file isolation could hide some cross-file consequences. The alternative pool experiments changed the execution conditions and exposed assumptions that the default mode had allowed to remain latent. The VM User Timing failure was a different environment-contract issue, also exposed only when the host context changed. We had no general fixture contract or mechanical post-test check proving that acquired resources had been disposed and shared host state restored.

So the contradiction is only apparent: **“do the right thing right from the start” was a design rule, but “start” was not guarded by a complete resource-ownership model or a mechanism that checked it**. The rule applied prospectively to new structure, several of its critical judgments remained review-only, and the extant test infrastructure had not received the audit needed to discover the omissions. The doctrine was stronger than the net enforcing it.

### What the audit should resolve

The audit should not simply add another paragraph saying “remember to clean up.” It should determine whether the missing invariant is already fully implied by ADR-0012 P2 and ADR-0011, or whether the corpus needs a distinct, explicit lifecycle/ownership law. In either case, the answer must close both the legacy-coverage gap and the authoring-time gap:

- **Retrospective coverage:** audit existing test fixtures, services, helpers, and asynchronous caches for resources that can outlive their logical owner. Include test infrastructure as production-quality code; do not assume that test-only code is outside structural hygiene.
- **Construction-time ownership:** every acquisition should have an explicit owner and a type/API that carries the disposal or cancellation obligation. Examples include a service connection handle, a callback-bracketed mounted fixture, descriptor-preserving global-stub installation, and an owner-bound token/generation for pending asynchronous work.
- **Mechanized fixture invariants:** establish shared fixture primitives and proportionate tests/gates so teardown is unconditional on success and failure, cleanup order is correct, and helper-installed global state is restored exactly. Prefer constraining the acquisition API over trying to detect every forgotten cleanup after the fact.
- **Class-wide detection:** use ADR-0011 Rule 4: a gate should quantify over resource ownership/acquisition shapes, not a list of the files that happened to leak this time. Where the predicate cannot be made mechanically reliable, declare the review-only surface and the audit cadence honestly.
- **Completion evidence:** treat each identified lifetime as an obligation with an owner, a disposal path, and a regression witness. A green assertion suite alone is not proof of teardown completeness.

The residual `useNodePositionHashes` pending-fill lifetime remains an explicit audit target; PR #521 did not close it. The audit must also verify whether similar ownership gaps remain elsewhere before declaring the class eliminated.

This answer is a diagnosis to be tested by the audit, not a pre-written verdict that a new ADR is necessarily required. A new ADR is warranted only if the audit establishes a genuinely uncovered rule or enforcement obligation. If the existing laws already cover it, the corrective action should instead be to apply them retroactively where required and install the missing mechanisms. Either way, the executive failure is not that the creed was too weak; it is that the codebase had not made the creed's ownership obligations unavoidable at the point where resources are created.
