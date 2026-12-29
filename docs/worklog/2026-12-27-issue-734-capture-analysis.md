# Issue #734 capture analysis tooling

Date: 2026-12-27

Branch: `feat/734-capture-analysis`

Base: `feat/734-browser-js-rendering-discrimination` after PR #740 merged via
merge commit `38d5b216dcef2d4ad328e73bafff1a0aadebd1d5`.

This branch adds offline analysis tooling for the #734 Chromium traces, raw
Gecko profiler exports, isolation sidecars, and optional pure Node baseline.
It does not contain another attempt to fix the capture-workload defects tracked
by #739. The branch is intended to remain isolated and can be reviewed or
discarded independently of the feature branch.

## Tool surfaces

- `frontend/scripts/perf-issue-734-analysis.ts` owns the typed analysis
  results and pure decoders for Chrome trace events and Gecko raw-profile
  tables. It also owns workload-signature validation and cross-browser
  comparability.
- `frontend/scripts/perf-issue-734-gecko-parse.mjs` analyses raw Firefox
  `.profile.json` files, preserving process/thread separation.
- `frontend/scripts/perf-issue-734-report.mjs` recursively discovers
  `.isolation.json` sidecars, validates their relationship to the raw
  artefact, and produces JSON and Markdown campaign reports.
- The capture drivers copy the in-SPA `keyboard-summary` or
  `tree-expansion-summary` User Timing detail into schema-3 sidecars before
  the page/context is destroyed. Gecko raw User Timing markers do not replace
  the SPA summary: the sidecar carries the explicit structural/workload
  witness that the report uses.
- The two npm aliases are `perf:issue-734:gecko` and
  `perf:issue-734:report`. The analysis contract tests are
  `tests/unit/scripts/perf-issue-734-analysis.test.ts`; the core and its tests
  are included in `tsconfig.node.json` for strict typechecking.

## Admission contract

A capture is admitted only if its schema-3 sidecar:

1. identifies the expected browser and scenario and records the browser version;
2. attests that the isolated synthetic-identity and closed-network audit was
   installed and that persistent storage was cleared;
3. says the scenario completed and `valid: true`, with no scenario, isolation,
   capture, profile-export, or finalization failure;
4. carries a structured scenario summary;
5. records no refused API route, external HTTP request, or non-app WebSocket;
6. names a raw trace/profile that is inside the selected input directory,
   exists, is non-empty, matches the recorded byte count, and parses as the
   corresponding browser format.

Older sidecars remain historical artifacts but are reported as incomplete by
this analyzer because schema versions 1 and 2 do not supply the evidence
contract required for workload comparisons. A valid legacy trace must not be
silently promoted by this script.

## Analysis semantics

Gecko raw profiles are de-duplicated tables. The analyzer follows each sample's
stack index through the stack-prefix and frame tables to the string table. It
reports sample counts, top self/inclusive frame sample counts, and
interval-weighted timing estimates. `timeDeltas` reconstruct the sample
timestamps; the profile's configured sampling interval provides the nominal
time weight for each sample. Event-delay distributions are included only when
the optional `eventDelay` column is present. It extracts User Timing marker names and phase measures
from the raw marker table where available. When `performance.measure` duration
payload is absent, it pairs the matching `:start` and `:end` marks. Optional
frame category/subcategory columns expose sampled leaf-frame categories such
as GC/CC when the profile contains them. Processes and threads remain
separate; their sample counts are not added into a single fictitious thread.

GC/CC category samples, GC-like marker-name candidates, and explicit paired
GC/CC tracing-marker intervals are separate evidence surfaces. Category
samples are sampled execution attribution, not complete pause durations;
marker-name matches without paired interval endpoints are candidates only.
Paired marker intervals report their recorded start/end duration and retain
unmatched endpoint counts; they do not prove that the profile observed every
GC/CC pause. Sample weights are statistical estimates,
not exact function wall time. No allocation-stack attribution is claimed. The
report retains thread-level category samples, marker names, and sampled stacks
so a later investigator can inspect the native profile with version-aware
tooling.

Chromium analysis is scoped to the `scenario:<name>:start/end` marks when
available. It reports sample spans, PipelineReporter latency-to-present,
Blink LongTask count/duration, Vue render/patch instant marks, V8 CPU profile
sample weights, process-scoped `UpdateCounters` heap/DOM samples,
MajorGC/MinorGC collector spans, and separately identified detailed V8 GC
phase spans. The #734 capture enables `disabled-by-default-v8.gc` and records
the category set in its sidecar. Frame latency is not CPU time; LongTasks are
not GC. V8 sample weights are estimates and are not exact function wall-clock
durations. Memory counters are not allocation stacks or retained-heap data;
nested GC phases must not be summed as disjoint pauses. Missing or absent
tracks remain missing data.

The workload comparator refuses to compare unless both Chromium and Firefox
are represented, environment and configuration signatures match, and each
measured run carries a complete structural witness. Keyboard checks include
delivered/claimed event indices, default-prevention state, actual handler
invocation indices, cursor transitions, and exact final path. Tree checks
include fork fan-out, configuration, screen calibration, and collapsed/
expanded node-edge-layout witnesses. No amount of timing similarity can
compensate for different work.

The campaign report also checks whether two complete Chromium–Firefox–Firefox–
Chromium ABBA blocks exist for each scenario. This is a campaign-completeness
signal, distinct from the validity of any one capture. When a Node baseline is
supplied, the report verifies graph and matching navigation/tree witnesses;
it does not pretend that Node elapsed times and browser phase timings are the
same measurement surface.

## Execution

From `frontend/`:

~~~sh
npm run perf:issue-734:gecko -- "$OUT"/firefox/*.profile.json \
  --top 20 --json-out "$OUT/firefox-profile-analysis.json"

npm run perf:issue-734:report -- --input "$OUT" \
  --node-baseline "$OUT/node-baseline.json"
~~~

The report writes `issue-734-analysis.json` and
`issue-734-analysis.md` inside `$OUT` unless paths are overridden.

## Verification status

This branch was authored through the repository's GitHub interface. The
analysis contract tests and strict typecheck inclusion are committed, but no
local test run, build, lint run, hosted CI run, or browser capture has yet been
performed for this branch. The Gecko `MOZ_PROFILER_SHUTDOWN` smoke behavior
merged in #740 also remains a target-machine verification item. Do not treat
the presence of scripts or synthetic unit fixtures as evidence that the actual
machine's Firefox export path works.


## Addendum — Gecko analysis module parse failure (2026-12-27)

The first local invocation of `perf:issue-734:gecko` failed while Node was
loading `perf-issue-734-analysis.ts`, before either raw profile was read. The
cause was a duplicate lexical declaration: the mutable `lastSampleTime`
binding used to validate sample chronology was redeclared as a `const` for
the final timestamp in the same function scope.

The defect class is a lexical binding collision in executable source. A
domain-level data type cannot make malformed ECMAScript syntax unrepresentable;
the relevant admission boundary is a successfully parsed and typechecked
module. The operational lapse was that automated source edits introduced the
second declaration while the existing binding remained, and the final handoff
checks inspected text but did not execute a module parse, the strict Node
TypeScript check, or the CLI.

Commit `226a478f7fafb401e8c9113eb5870876356bf542` renames the terminal sample
binding to `finalSampleTimestamp`. A source re-read confirms there is exactly
one lexical declaration of `lastSampleTime`. The branch has no GitHub push
workflow run or combined commit status for this correction; the reporter's
CLI and analysis tests therefore remain unverified until run on the checkout.


## Addendum — two-command campaign and navigation-count input (2026-12-27)

The initial keyboard-tree CLI accepted a non-negative integer for the
--navigation-steps option; the literal N in the usage example was schematic,
not an executable value. The invocation that supplied N was therefore
rejected at the argument boundary before the benchmark started. The
benchmark's default path already selected the complete fixture mainline, so
manually supplying that count was unnecessary.

The CLI now models the input as the discriminated choice auto or a validated
non-negative safe integer. Auto (also the default when the option is omitted)
selects the complete mainline. A literal N remains invalid and is rejected
with an actionable message; accepting it would merely replace a useful
boundary rejection with an ambiguous or guessed workload size.

The generalized failure class was a schematic placeholder exposed at a
command boundary without being clearly distinguished from a runnable
argument. The type-level contract is NavigationSteps = Auto |
NonNegativeSafeInteger, constructed only by the CLI parser; arbitrary strings
cannot inhabit either case. The operational lapse was that the docs showed N
beside runnable commands without also providing the no-option/default
invocation, and the capture protocol required several independent manual
commands whose settings could drift.

The workflow is consolidated into two user-facing commands:

- perf:issue-734:capture performs preflight, the Node baseline, and two full
  Chromium–Firefox–Firefox–Chromium ABBA blocks for each of the two scenarios.
  Its defaults produce sixteen browser captures and one Node baseline.
- perf:issue-734:analyze discovers the manifest and Node baseline, validates
  all sidecars/raw artefacts, analyses Chromium and Gecko data, checks
  comparability and ABBA order, and writes the JSON/Markdown report.

The standalone Gecko parsing invocation and separate report invocation are
removed. The existing Chromium and Firefox capture drivers and pure Node
baseline remain subordinate implementation workers; they are no longer
exposed as separate Issue #734 npm commands.

The producer preflights the dev server and browser executables, refuses to
reuse an output directory, enables Chromium V8 CPU sampling and detailed GC
events, and stops on the first failure. Each child process has exact
stdout/stderr log files and a timestamped event-order log; output is also
streamed live. The atomically updated campaign manifest records the intended
task count, configuration, command/cwd, exit status, duration, log paths, and
the first failure. Already-written traces, profiles, sidecars and logs are
retained. The analyser accepts a failed/incomplete manifest and writes a
partial diagnostic report rather than misrepresenting the campaign as
complete.

Verification status: this change has been authored through the GitHub Git
data API. No local execution of the producer, browser capture, analyser,
analysis tests, strict typecheck, build, lint, or hosted CI has yet been
performed for this addendum. In particular, the target-machine Firefox
shutdown smoke behavior remains unverified. The campaign tooling must not be
treated as validated until the two commands and the repository checks have
actually run on the target checkout.


The analyser treats evidence-gate failure as a non-zero command result. It
still writes JSON and Markdown diagnostics first, including capture admission
reasons and the manifest task/log ledger. This makes partial campaign analysis
useful without allowing an incomplete campaign to be mistaken for a successful
result. The producer's own stdout/stderr transcript is retained separately
from each child task's exact stdout/stderr and timestamped event-order log.

## Addendum — separate host display, browser screen and page viewport evidence (2026-12-28)

The latest admitted campaign evidence resolves the #741 tree mismatch. All eight tree captures used the same host fingerprint, X11 display :0.0, XRandR framebuffer 1280×800, connected output Virtual-1 at 1280×800, page viewport 1280×720, and device scale factor 1. The four Google Chrome captures reported window.screen 1280×720; the four Firefox captures reported 1280×800. Both engines' captures were individually valid, and the graph, collapsed/expanded DOM counts, layout checksums and tree screen calibration matched.

The recorded outer-window dimensions also differ by engine (Chrome 1288×805; Firefox 1282×831). In particular, Chrome's reported outer-window height exceeds its reported Screen API height. This reinforces that window.screen is a browser-exposed presentation observation, not an authoritative measurement of the host X11 framebuffer. The maintainer's source search for screen.width/height, window.screen, and CSS device-width/height returned no application references (exit status 1). The scenario's measured viewport remains explicit and equal.

**Defect class:** measurements from distinct authorities and coordinate spaces were conflated into one workload identity. The comparison signature combined the host X11 framebuffer/output witness with browser Screen API dimensions, making a browser-specific presentation observation reject otherwise equivalent application work.

**Type/contract:** the comparison boundary now distinguishes HostDisplayWitness (XRandR framebuffer and connected outputs), BrowserScreenObservation (the Screen API), PagePresentationObservation (visibility and outer-window measurements), and PageViewportWitness (the page's actual viewport). Workload identity includes host display and page viewport. Browser screen and outer-window observations remain required, validated, retained per capture, and emitted separately in the Markdown report; they are not equality keys. A genuine host-display or viewport mismatch remains fail-closed.

**Operational lapse:** the original comparison assembled host and browser-provided values into a single display signature without establishing which authority represented the tested workload's environment. The capture sidecar already retained the separate raw observations, but the analyzer treated browser Screen API equality as a prerequisite for tree comparability.

Regression coverage models the observed 720/800 case, verifies that it remains comparable with equal host/viewport evidence, and verifies that host-framebuffer and page-viewport mismatches still reject comparison.

Verification: source and test changes are committed, but the focused test, strict typecheck, lint, build and CI have not been executed in this session. No campaign recapture is justified by the present evidence; rerun the analyzer against the existing c1 artifacts after the change. The keyboard autorepeat equivalence gate remains independent and unresolved.


## Addendum — fixed-cursor TreeWidget viewport witness (2026-12-28)

The #741 line-7/line-8 observation was not represented by the existing tree
workload evidence. The tree scenario recorded graph cardinality, SVG node/edge
counts, layout checksum and expansion timing, but it did not record which
mainline move nodes were actually visible inside the user-facing TreeWidget
scrollport. The keyboard scenario recorded cursor paths, but its timed
autorepeat paths were not equivalent across browsers. Neither was a valid
substitute for a fixed-command presentation observation.

**Defect class:** an externally observed UI result was not part of the
benchmark's typed evidence contract. A structurally identical rendered tree
could therefore be reported without enough information to determine whether
the same mainline nodes were visible to the user.

**Type/contract:** the new `TreeMainlineViewportWitness` is derived from the
exact mainline path, the rendered SVG node-circle bounds, and the measured
TreeWidget scrollport/effective clipping rectangle. Its path-index sets
distinguish centre-visible nodes, any partial intersection, and full
containment. Construction fails when any mainline node lacks a unique rendered
counterpart or its geometry is invalid. The analyzer separately decodes
`TreePresentationMilestoneEvidence`; it checks the midpoint cursor, viewport
geometry, layout witness, ordered path indices, and the partition between
partial and fully visible intersections. Missing or contradictory output
evidence remains unavailable/rejected, never a zero-line result.

**Operational lapse:** the initial #734 capture contract treated tree structure
and expansion as sufficient UI evidence, and did not add a fixed cursor
milestone or retain scrollport geometry when the maintainer first reported the
visible-line difference.

The keyboard scenario now adds a separate `nav.goTo` milestone to the
midpoint of the same fixture mainline after its timed-autorepeat samples. It
waits for Vue flush and two animation frames, then records page viewport,
TreeWidget client size, effective clip, scroll offsets, orientation/cell size,
visible mainline indices, partial/full intersections, cursor visibility,
rendered tree counts/checksum, and elapsed time from the fixed command through
the two-frame observation. This is outside the autorepeat measurement windows
and does not change the latest-wins input path or claim that timed-autorepeat
work is equivalent.

The analyzer reports this as an independent presentation-evidence class and
includes per-capture rows in Markdown. The full campaign admission gate now
requires a valid milestone for each keyboard capture; SPA workload admission
and native-profiler admission remain separate. The result does not itself
establish that the original line-7/line-8 symptom has been reproduced; a new
same-host Chrome/Firefox campaign must supply that evidence.

Focused pure geometry and analyzer decoder tests were added, and the existing
keyboard scenario integration test now checks the separate milestone channel.
No local test, typecheck, lint, build or hosted CI result is claimed yet.


### Correction — derive the visible tree from the selected cursor path

The first implementation of the presentation milestone derived a mainline-only
layout. A later source review identified that `TreeWidget.ensureVisible`
also reveals a non-mainline edge when the selected cursor path enters a
variation. The benchmark fixture currently selects its first-child path, but
the evidence boundary must not rely on that incidental property.

The expected layout now derives a `Map<NodeId, NodeId>` of parent-to-selected
child edges from the exact measured cursor path and passes that predicate to
the production `filterToExpandedSubtree`. This mirrors the component's
cursor-path reveal policy: mainline edges remain implicit, only selected
variation edges are revealed, and unrelated sibling branches remain hidden.
The DOM witness still validates every path node against the actual SVG, so a
mismatch in the renderer's reveal state fails closed.


### Calibration correction — distinguish the active path from SVG traversal order

The SVG renderer inserts nodes in engine-layout traversal order: root first,
then the root's first child. The selected cursor path can instead enter a later
variation child. Calibration must therefore use the root's actual first
rendered child as its one-cell orientation/scale anchor, not `mainline[1]`.
The exported calibration helper now reads that child identity from the board
graph and resolves its position in the same filtered layout. The selected
cursor path remains the independent set used to classify viewport-visible
nodes. This keeps coordinate calibration valid when the active path follows a
variation.


A focused regression test now pins the calibration case: root and its first
rendered child define a vertical 24px grid, while the selected cursor path
enters the root's second child at a different grid coordinate. Calibration
must still resolve the rendered orientation and cell size from the actual
first-child SVG order.


### Reporting correction — separate decoding from trusted presentation admission

The capture table previously displayed the decoder result as if it were the
final provenance decision, and the summary count likewise counted decoded
milestones without requiring an admitted sidecar. The typed evidence boundary
distinguishes a decoded geometry value from admitted capture evidence; the
report now labels a decoded value from a rejected sidecar as untrusted and
counts only sidecar-admitted milestones. The operational lapse was reusing the
decoder status for a downstream admission count without applying its provenance
precondition.


## Addendum — strict Gecko decoder and error-boundary verification repair (2026-12-28)

The target checkout's `vue-tsc -b` run exposed 54 errors in the new/previous
#734 branch. The Gecko marker-decoder diagnostics were present already at
parent commit `a767111`; this session's presentation-witness change did not
introduce them. The diagnostics nevertheless prevented the current branch
from meeting its verification bar.

**Defect class:** untrusted profiler table cells and discriminated marker
phases were validated procedurally but not translated into fully narrowed
values before downstream use. Nullable string-table indices/names reached
collection operations, and a mutable `GeckoMarkerTiming` local could remain
unassigned on a control-flow path the compiler could not prove unreachable.
The same class appears in test fixtures when malformed external JSON rows are
represented by an over-specific inferred tuple/union rather than untrusted
cells.

**Type/contract:** the Gecko decoder now has a schema-discriminated
`readMarkerTiming` boundary. It accepts an untrusted row plus a
`GeckoMarkerTableSchema` and returns one complete
`{ category: string | null; timing: GeckoMarkerTiming }` observation.
Phased records are translated by a separate function whose return type is the
`GeckoMarkerTiming` discriminated union; each supported phase returns its
corresponding case, while unsupported phases refuse at the boundary. Marker
string-table indices and resolved names are constructed as validated
`number`/`string` values before collection use. User Timing's entry type is
narrowed to `'mark' | 'measure'`, then paired with the marker-timing union to
produce a complete typed start/duration observation. A missing phase or
incompatible interval/entry-type pair cannot become an uninitialized local.

Malformed profile tests now explicitly treat mutable row cells as
`unknown[]`, matching the decoder's external JSON boundary. The keyboard
summary fixture explicitly owns its separate presentation-milestone field
and keeps measured samples typed when an override replaces them.

**Operational lapse:** the Gecko decoder's strict TypeScript build had not
been run against the target package toolchain before the earlier source work
was committed. The full repository lint was also not run; two conversions in
the analyzer and seven in the capture producer duplicated the
unknown-to-message logic instead of using the repository's shared
`errorToMessage` boundary. The latest full build/lint output now exposed
both the older parser debt and the test-fixture typing gaps. The conversions
have been routed through the shared helper; caller-specific failure
classification and the fatal stack output remain at their owners.

Verification status: these changes are committed as source and regression
tests only after the maintainer's reported build/lint failure. No successful
target-machine build, test run or lint run is claimed until the commands are
rerun on the Node 26 checkout.


### Correction — keep the phased timing translator explicit

A post-commit source audit found that the consolidated `readMarkerTiming`
boundary called `readPhasedMarkerTiming` after that helper had been omitted
during the refactor. The phased translator is now present as an explicit
schema-specific function. Each phase returns its corresponding
`GeckoMarkerTiming` case, and the admitted `GeckoUserTimingEntry.entryType`
is narrowed to `'mark' | 'measure'`, matching the decoder's validated
boundary rather than advertising impossible arbitrary-string/null states.

**Operational lapse:** the source-only review did not verify every helper
reference after consolidation, and the target TypeScript compiler was not
available to detect the unresolved symbol. The follow-up is a separate
forward-only commit; the branch still requires the maintainer's target
toolchain build before it can be considered verified.

### Correction — preserve the repeat-count type in the keyboard fixture

The maintainer's next target build reduced the remaining compiler failures to
one test-fixture error: the fixture's `Record<string, unknown>` contract left
`repeatsPerSample` unknown at the assertion that derives the legacy requested
keydown count. The fixture now declares `repeatsPerSample: number`, its
override contract accepts only an optional number, and the constructor
re-establishes the numeric value explicitly after spreading overrides.

**Type-level prevention:** the test fixture must not represent a known numeric
field as an arbitrary unknown record entry. Its contract now makes nonnumeric
repeat counts unrepresentable to callers of the fixture.

**Operational lapse:** the fixture-only typing change was not followed by a
target TypeScript build before handoff. The maintainer's build exposed the
incomplete fixture contract; the correction was made without weakening the
assertion or adding a cast.

Verification status: the reported single error is addressed in source, but
the target build, lint and tests have not been rerun from this environment.

### Correction — native Node ESM import resolution

The sole remaining test failure came from the new import of
`../src/lib/error-message` in `perf-issue-734-analysis.ts`. The module is
loaded directly by Node 26 as an ES module in the process-boundary test.
Bundler resolution accepted the extensionless specifier, but Node's native
ESM resolver correctly refused to resolve it to `error-message.ts`.

The import now names `../src/lib/error-message.ts` explicitly. In addition,
`tsconfig.node-native.json` checks the native-loaded #734 TypeScript modules
under TypeScript `NodeNext` resolution, and `npm run build` runs that check
after the existing Vue project build. This makes the Node ESM extension
contract a compile-time requirement for this module graph rather than relying
only on the child-process test to discover a resolution failure.

**Generalized defect class:** a relative module specifier can be accepted by
a bundler-oriented TypeScript resolver while remaining unresolvable by the
native Node ESM loader that executes the emitted/source module graph.

**Type-level prevention:** native-loaded TypeScript modules are checked under
`moduleResolution: "NodeNext"`, which enforces Node's relative import
specifier rules. The explicit `.ts` extension is also the runtime target's
actual source-file identity.

**Operational lapse:** after introducing the shared `errorToMessage` import,
the build was rerun but the process-boundary test was not. The bundler-mode
build therefore masked the native-loader failure already covered by that
test. The build now includes the corresponding NodeNext check.

Verification status: the user's reported test failure is addressed in source
and the additional checker is wired into the build. Neither the updated build
nor the complete test suite has been rerun from this environment.

### Verification correction — target checkout is green

After the native Node ESM resolution correction, the maintainer confirmed that
the target Node 26 checkout is back to baseline: the build, lint and test run
all pass. This supersedes the earlier handoff statements that those source
checks remained outstanding; those statements remain as an accurate historical
record of the earlier handoff state.

This verification covers source/build/test health only. It does not certify a
new #734 browser campaign, admission of the fixed-cursor presentation witness,
or comparative performance conclusions. The latest commit
`c4ff35ab90e73c896ff353502836ea83fdff887d` has no GitHub status checks or push
workflow runs recorded, so hosted CI remains a separate acceptance item.

## Campaign update — c3 evidence admission (2026-12-28)

The maintainer ran the current analyser against
`~/w/capture_output/c3/`. The command reported:

- 16/16 captures fully admitted (eight Chromium and eight Firefox).
- Independent SPA evidence admitted.
- Native profiler evidence admitted for all captures.
- Fixed-cursor TreeWidget presentation milestone evidence admitted for the
  keyboard captures.
- Tree-expand-collapse workload comparable across browsers.
- Keyboard timed-autorepeat workload equivalence remains false.

The capture listing contains two Chromium–Firefox–Firefox–Chromium blocks for
each scenario. The analyser emitted no `NOT ADMISSIBLE` diagnostic in the
reported output. This establishes that the complete c3 campaign satisfies
the current capture/evidence gates, including the tree workload comparison
preconditions.

The keyboard false result remains intentional evidence, not a capture failure:
the timed autorepeat runs do not establish equal processed navigation work
and must remain an input-path characterization rather than an equivalent-work
algorithm comparison.

The presentation flag means that every keyboard capture has an admitted
fixed-`nav.goTo` TreeWidget viewport witness. It does not by itself establish
whether the earlier seven-versus-eight visible-line observation reproduced.
The generated Markdown report contains per-capture visible-centre indices,
partial/full intersections and time-to-two-frame-observation; those values
must be read before drawing that conclusion. Likewise, tree SPA User Timing
and native-profiler distributions must be inspected before attributing a
browser difference to scripting, Vue, layout, paint or engine execution.

The raw campaign remains outside Git at the operator's
`~/w/capture_output/c3/` location. No performance conclusion or browser
winner is asserted by this admission update.

## Addendum — workload-scoped native profiler attribution (2026-12-28)

The c3 campaign evidence was extended with the maintainer's compact profiler
timeline export at eph-bench-2:frontend/ephemera/x.json. It covers all eight
tree captures. The four Firefox profiles expose all five workload sample
start/end marks in the Web Content process. Their child-process meta.startTime
offsets from the root profile are 979.9316 ms, 961.0698 ms, 969.2339 ms and
959.8391 ms. The windows are enclosed by the corresponding thread sample
timelines. The existing Firefox profiles therefore contain the origin and
workload marks needed for process-aligned scoping; recapture is not required
merely to discover those offsets.

The Chromium trace export establishes that Profile and ProfileChunk events
use the same process/profile identity but different event TIDs. The initial
Profile event carries the sampled-thread identity and trace timestamp.
ProfileChunk records carry samples and their timeDeltas in sibling args.data
fields beside args.data.cpuProfile. The previous analyzer grouped by
PID/TID/profile ID and read timeDeltas from inside cpuProfile, thereby
breaking the stream association and discarding the sample timing.

**Defect class:** native-profiler records from one logical profile were
partitioned by the transport event's thread identity, and a field from a
versioned external record was read from the wrong structural owner. As a
result, workload-scoped sample evidence could not be reconstructed even when
the trace contained it.

**Type/contract:** V8 Profile and ProfileChunk are now joined by the
process/profile identity, with the Profile event retaining the sampled TID
and trace-clock anchor. timeDeltas are decoded at their actual sibling path.
The analyzer constructs a distinct per-sample trace-clock window from unique
User Timing start/end marks; V8 stack evidence is projected into those windows.
Gecko windows are constructed from exactly one start/end pair per sample,
bound to one source thread, then aligned from each process-local profile clock
using the child/root meta.startTime offset. The resulting evidence types keep
process/thread identity and the time unit/clock-domain label.

Per-window Gecko stack/category counts and GC marker phases are now retained.
A marker interval that only overlaps a workload boundary remains labelled as
an overlap; it is not promoted to a contained interval or a pause duration.
Chromium collector spans and V8 GC phase spans are included only when their
complete spans fit inside the individual workload window. Scenario-envelope
memory counters remain separate. The old native 'phase distributions' were
actually User Timing duration distributions; that aggregation has been
removed rather than relabelled as CPU evidence.

Native artifact parse admission and native workload-attribution admission are
now separate report fields. The latter additionally requires admitted
sidecar/SPA provenance for each contributing tree capture. Successful JSON
decoding or artifact integrity alone cannot make whole-profile stacks or GC
markers workload-attributable.

**Operational lapse:** the analyzer treated successful parse/integrity
admission as sufficient for stack/GC aggregation without applying the decoded
User Timing windows. The Chromium decoder also used an over-specific
PID/TID/profile key and assumed a different timeDeltas owner. The earlier
report then aggregated User Timing duration measurements under a native
profiler heading.

**Verification boundary:** source and regression tests have been authored,
but no local execution of the focused tests, strict typecheck, lint, build or
full suite is claimed in this session. The branch has no hosted push workflow
run or commit status checks recorded at this point. The x.json export's
Chromium summary was produced by a diagnostic that itself read the wrong
timeDeltas path and did not retain the external ProfileChunk end boundary.
Consequently, V8's monotonic-to-trace clock mapping—including the
suspend/resume discontinuity condition—remains unverified against the raw c3
trace. The implementation must not claim Chromium native workload
attribution until a corrected diagnostic reconciles the Profile anchor,
external per-chunk deltas, and final ProfileChunk boundary. No new browser
campaign is justified until that check establishes that the existing trace
lacks the required timing evidence.

## Diagnostic correction — V8 clock export (2026-12-28)

The first inline V8 clock diagnostic did not produce evidence. Its invocation
redirected stdout directly to the destination with shell `>`, which truncates
the destination before Node starts. The script also used optional-chain
comparisons of the form `ending?.traceUs !== null`; when `ending` was null,
the comparison evaluated as `undefined !== null`, and the following
dereference threw. The same defect existed in the anchor guard. This explains
the zero-byte `v8-clock-diagnostic.json` committed on eph-bench-2. That file
must be treated as an empty failed output, not as a diagnostic result.

The generalized defect is a nullable value being used through an optional
chain while its absence is tested against `null` rather than narrowed
explicitly. The operational lapse was not executing the generated diagnostic
against a small fixture or checking its exit status and output byte count
before asking the maintainer to commit the result.

A replacement diagnostic is now present at
`frontend/scripts/perf-issue-734-v8-clock-diagnostic.mjs`. It groups
Profile/ProfileChunk by `(pid, profileId)` independently of event TID, reads
`args.data.timeDeltas` and `args.data.endTime`, preserves the Profile event
sampled TID and translated trace timestamp, and checks for unique anchor and
final end-boundary records. It reports start/end clock offsets, their drift,
trace-vs-monotonic durations, sample-delta residuals, and sample counts in
each per-sample User Timing interval. It does not impose an undocumented
numeric tolerance or claim the mapping is admitted merely because values
exist.

The replacement writes JSON to a PID-specific temporary file and renames it
into place only after serialization succeeds. Per-capture read/parse failures
are recorded in the JSON output; a fatal input/output failure is reported on
stderr and leaves any existing destination untouched.

Clock interpretation follows Chromium DevTools' SamplesHandler: the Profile
event's translated trace timestamp supplies the trace-clock origin; its
`args.data.startTime` is a CLOCK_MONOTONIC value and is not itself used as a
trace timestamp. ProfileChunk `timeDeltas` are decoded from `args.data`, and
the final chunk's `args.data.endTime` is compared with that chunk's translated
trace timestamp. References:

- https://github.com/ChromeDevTools/devtools-frontend/blob/main/front_end/models/trace/handlers/SamplesHandler.ts
- https://chromium.googlesource.com/v8/v8/+/main/src/profiler/profile-generator.cc

**Verification boundary:** the replacement script passed a JavaScript syntax
parse in this session. It has not yet been executed against the local c3 raw
trace files. No clock reconciliation result is claimed until a non-empty
output with all four Chromium captures and their profile-level diagnostics is
available and inspected.

## Diagnostic projection defect and typed correction (2026-12-28)

The first run of the replacement diagnostic reached all four Chromium captures
but emitted one per-capture error: `cumulativeTimeDeltaUs is not defined`. The
local accumulator was named `cumulativeDeltaUs`, while the output object used
the former name as shorthand. The catch boundary converted the ReferenceError
into a capture error entry; it did not produce any clock measurements.

The generalized defect is a record-field projection whose source binding does
not exist: a field label was accidentally reused as a local variable name.
The operational lapse was again incomplete execution verification: syntax
parsing had been treated as sufficient despite not exercising object creation
or checking the produced capture records.

Rather than leave the diagnostic as unchecked JavaScript, the tool has been
converted to TypeScript with explicit types for workload windows, Profile
anchors/chunks, sample observations, V8 profile diagnostics, and the overall
capture result union. It is included in `tsconfig.node-native.json`'s strict
check. The projection is now explicit:
`cumulativeTimeDeltaUs: cumulativeDeltaUs`. An end-to-end Vitest contract test
executes the CLI against a synthetic trace with different Profile and
ProfileChunk TIDs, one clock anchor, a final monotonic boundary, and a marked
workload interval. The test asserts the complete result field and expected
window-scoped sample totals.

Verification boundary: the typed script and test have been committed, but
this environment has not run the repository typecheck or Vitest suite. The
four raw c3 captures remain unanalysed until the typed CLI has passed that
test and the generated report contains no capture errors.

## Workload-scoped Chromium GC distribution contract (2026-12-28)

The first native-script typecheck exposed a defect in the newly added
workload-window GC collector projection. `pairDurations` returns raw
`number[]` duration samples, but the result was assigned to a value named
`durationMs` and then projected as though it were a `Distribution`.

The generalized defect class is a representation-state mismatch: raw
observations and their statistical summary were represented by the same
unqualified value name, allowing consumers to assume the summarized
structure before the summarization boundary. The operational lapse was
that the existing test covered whole-trace GC collector summaries but did
not assert the new per-workload-window collector result; the required strict
typecheck was also not run before the preceding commit was presented.

The code now names the raw result `durationSamplesMs`, derives the typed
`Distribution` as `durationMs = summarizeNumbers(durationSamplesMs)`, and
retains `eventCount: durationMs.sampleCount` so the count and distribution
describe the same completed duration observations. The contract test now
asserts the scoped collector distribution in `gcWorkloadWindows` as well as
the whole-trace collector summary.

Verification boundary: the maintainer's reported native typecheck caught
this mismatch. The correction and regression assertion are committed, but
the typecheck and Vitest test have not yet been rerun on the correction.

## Scoped-analysis test oracle corrections (2026-12-28)

The focused test run after the native typecheck correction found two failed
expectations in `perf-issue-734-analysis.test.ts`; the other 35 tests passed.
Neither failure demonstrated a production calculation defect.

1. The Gecko legacy-marker fixture supplies `category: 'GC'` in the marker
   payload while the marker schema has no category table column. The decoder
   correctly falls back to the payload category. The old assertion expected
   null despite the explicit fixture value; it now expects `GC` and documents
   the source of that category.
2. The Chromium V8 fixture anchors the first sample bucket at trace time 0 µs
   with a 1000 µs delta, while the workload starts at 100 µs. The bucket
   intersects the workload for 900 µs, not 1000 µs. With the next two buckets
   each contributing 1000 µs, the correctly attributed duration is 2.9 ms
   across three selected sample endpoints. The assertion now expects 2.9 ms
   and documents the interval arithmetic.

The generalization is twofold: marker category provenance should remain
distinguishable (table-derived, payload-derived, absent) until projection;
and a V8 sample's full bucket interval must be intersected with the half-open
workload interval before attributing time. `sampleCount` counts selected
sample endpoints; `sampledDurationMs` reports only interval-overlap weight.
The operational lapse was stale expected values not being reconciled with
the fixture's explicit payload and the workload-boundary intersection rule.

Only test expectations and explanatory comments changed; production
attribution code was not altered. Verification boundary: the maintainer's
reported run had 35 passing and 2 failing tests. The corrected test file has
not yet been rerun.

## Scoped V8 per-function sample-weight expectation (2026-12-28)

The rerun of the Chromium trace-analysis test exposed one remaining stale
expectation: the scoped `navigateNext` function estimate expected 2 ms but
the analyzer returned 1.9 ms. The fixture's V8 nodes map both first samples
to `navigateNext`; each bucket has a 1 ms delta. The first bucket is `[0,
1000)` µs and intersects the workload `[100, 150100)` µs for 900 µs. The
second bucket contributes 1000 µs. Therefore its scoped self estimate is
1.9 ms across two selected samples. The whole-profile `topFunctions` result
remains 2 ms because it is not clipped to the workload window.

The generalized defect is conflating sample cardinality with attributed
sample weight: two samples do not imply two full milliseconds once one
sample interval is clipped by a workload boundary. The operational lapse
was updating the workload's aggregate sampled duration expectation to 2.9
ms while leaving its per-function projection at the un-clipped 2 ms value.

Only the scoped test expectation and explanatory comment changed; production
code is unchanged. The worklog's prior 35/2 result and this remaining failure
are preserved as history. The corrected test has not yet been rerun.


## Real c3 V8 clock diagnostic review and diagnostic-boundary correction (2026-12-28)

The maintainer supplied the output committed at c9c71c38dd2fe5e34aa74149e8f6254fcd20e1ee
(frontend/ephemera/v8-clock-diagnostic.json, the only file changed by that
commit). The report contains four Chromium captures, each with admitted
per-sample User Timing windows and one V8 profile. It reports 41,584–42,250
samples and an equal number of time deltas per profile, but also reports no
finite endTime boundary, an invalid-delta condition, and zero workload-window
samples. Those zero counts are not yet evidence that no V8 samples overlap the
workload: the diagnostic skipped an entire chunk when any delta in that chunk
was invalid, then continued accumulating later chunks. That creates a false
timeline after the skipped chunk. It also failed to emit the invalid values,
their indices, or the range of timestamps it did successfully reconstruct.

The generalized defect class is loss of clock-domain and sequence provenance
at a trace-decoding boundary. A raw Profile/ProfileChunk event must not be
collapsed into an unqualified timestamp/sample record: the Profile.ts value
is in the translated trace clock, while args.data.startTime and
args.data.endTime are CLOCK_MONOTONIC values, and timeDeltas are monotonic
intervals. A valid reconstruction is the Profile trace timestamp plus the
cumulative time deltas, subject to detecting divergence between monotonic and
trace clocks. The endTime value is not itself a translated trace timestamp;
the ending ProfileChunk event's own ts is the trace-clock endpoint. The
offset difference between start and end can be used to observe clock drift,
but an absolute cross-domain subtraction must not be presented as a
same-domain timestamp comparison.

The type discipline is to retain distinct trace-time and monotonic-time fields
until a validation boundary has established the mapping, and to make sample
sequence reconstruction a prefix-preserving operation: after the first
invalid delta, later sample timestamps are unavailable rather than being
fabricated by silently omitting that interval. Invalid values need structured
provenance (chunk event timestamp, index in chunk, index in profile, and raw
value kind) so the defect can be diagnosed.

The operational lapse was that the diagnostic's test fixture covered only a
fully valid profile with a finite terminal marker. It did not cover a missing
terminal marker, invalid delta values, sequence interruption, or per-chunk
timestamp residuals. The real-capture run therefore exposed information the
fixture contract did not exercise. The original output is retained as
evidence; this addendum records the correction rather than rewriting the
prior diagnostic history.

The diagnostic now reports the Profile trace/monotonic start pair, first and
last chunk timestamps, endTime field-presence and value-kind counts, exact
invalid-delta examples, valid-prefix sample count and timestamp range, and
per-chunk residual distribution between the translated ProfileChunk ts and
the last reconstructed sample in that chunk. It stops reconstructing at the
first invalid delta instead of continuing on a shortened cumulative timeline.
A second CLI test covers a negative delta in a later chunk and the absence of
a terminal marker; it asserts that only the valid prefix is mapped and that
the later samples are not assigned false timestamps.

The format interpretation was checked against the V8 producer and Chrome
DevTools consumer:
- V8 computes each time delta from the prior sample (or profile start) using
  CLOCK_MONOTONIC, and documents adding those deltas to the initial Profile
  trace timestamp to obtain trace-clock sample timestamps; it warns that
  suspend/resume can break this mapping.
- V8 emits the final endTime as an unconverted monotonic timestamp and says
  the final ProfileChunk event's translated ts is the value to use for
  trace-clock timing.
- Chrome DevTools uses the Profile event's ts as startTime, appends the
  ProfileChunk timeDeltas, and falls back to the accumulated deltas when a
  final endTime is unavailable.

References:
- https://chromium.googlesource.com/v8/v8/+/main/src/profiler/profile-generator.cc
- https://github.com/ChromeDevTools/devtools-frontend/blob/main/front_end/models/trace/handlers/SamplesHandler.ts

Verification boundary: the maintainer's report has been inspected, but the
revised diagnostic has not yet been run against the raw c3 traces. No
conclusion about Chromium V8 workload attribution is claimed.


## Signed V8 sample-time deltas (2026-12-28)

Inspection of the second diagnostic output showed that the negative values
were not non-finite or non-numeric corruption. They are signed integer
differences emitted by V8 between consecutive sample time ticks. The V8
streaming producer explicitly serializes the difference between the current
sample timestamp and the preceding timestamp as an integer. Its consumer
(Chrome DevTools) appends these values without rejecting negative numbers and
accumulates them to reconstruct the profile timeline. Therefore, negative
values represent backwards sample timestamps and must be retained in the
reconstruction, not treated as an invalid encoding or silently discarded.

The generalized defect class was a sign-domain collapse: a signed time
difference was modeled as a non-negative duration. The type distinction is
between a signed sample-time delta (usable to reconstruct the next timestamp)
and a non-negative elapsed-time weight (usable to estimate time spent in a
sample's stack). One cannot substitute the latter for the former. The
operational lapse was treating the word "delta" as synonymous with positive
duration and not following the actual V8 serializer/consumer arithmetic.

The diagnostic now validates signed safe-integer deltas, accumulates negative
values exactly, records timestamp regressions and their total backwards step,
and reports chunk-event residuals against the reconstructed last sample in
each chunk. Absence of the final endTime marker is represented separately
as profileTerminationStatus = not-observed; it does not prevent reconstruction
of sample timestamps when all sample/delta pairs are present. This matches the
DevTools fallback that derives profile end time from accumulated deltas if no
terminal marker is present.

A separate malformed-representation test verifies that a non-numeric delta
still stops reconstruction at that point and leaves later sample timestamps
unavailable. The signed-delta fixture verifies that a profile without a final
endTime marker can nevertheless have a complete reconstructed sample
timeline, including a backwards timestamp step, when every sample/delta pair
is available.

References:
- https://chromium.googlesource.com/v8/v8/+/main/src/profiler/profile-generator.cc
- https://github.com/ChromeDevTools/devtools-frontend/blob/main/front_end/models/trace/handlers/SamplesHandler.ts

Verification boundary: the maintainer's preceding focused tests passed on the
prior diagnostic implementation. These new signed-delta changes and regression
tests have been committed but have not yet been run against the repository.
The raw c3 captures have not yet been reprocessed with this signed arithmetic.


## Signed-delta diagnostic projection follow-up (2026-12-28)

A source review after the signed-delta commit found two projection details to
tighten before execution: the typed profile result repeated the
profileStartMonotonicUs member, and the newly enforced safe-integer decoder
did not yet expose its non-integer rejection count in the result contract.
Both are corrected. The final sample residual and profile trace duration are
now based on the last chunk that actually carries samples, not a trailing
node-only chunk; the residual is withheld unless the full sample sequence is
reconstructed, so a valid-prefix endpoint cannot be mislabeled as the final
profile endpoint.

This is a continuation of the signed-time representation correction, not a
new production attribution change. The operational lapse was not reviewing
the complete typed projection after widening the diagnostic record. This
follow-up itself has not yet been typechecked or executed.


## Signed-delta test projection shape (2026-12-28)

The test's first diagnostic result annotation still named the per-window sum
selectedDeltaUs after the report field was renamed selectedSignedDeltaUs to
make its signed, non-duration semantics explicit. The assertion already used
the new output name; this follow-up aligns the read-side type with the
serialized result. The operational lapse was updating the assertion without
updating the adjacent structural type. No runtime behavior changed. The
updated test has not yet been rerun.


## Required V8 diagnostic projection counter omission (2026-12-28)

The maintainer's strict Node-native typecheck caught the V8 diagnostic result
object omitting `nonIntegerDeltaCount` even though the counter is
declared in `V8ProfileDiagnostic` and maintained while decoding.
The generalized defect class is incomplete serialization of a typed evidence
record: a computed field existed in the decoder state and the result contract
but was dropped at the projection boundary. The type discipline is to
contextually type the record constructor itself, not rely on an outer
`Array.map` expression to propagate its element type. The projection
callback now declares its `V8ProfileDiagnostic` return type, and
includes the non-integer counter in the serialized result.

The operational lapse was committing the new result member without running
the Node-native typecheck. The earlier Vitest regression did not exercise
compile-time completeness of the aggregate record.

The frontend static CI workflow now runs both
`npx tsc --noEmit -p tsconfig.node-native.json` and the focused
V8-clock diagnostic regression test on pull requests, in addition to the
existing full frontend typecheck and Vitest suite. This closes the execution
path that had allowed feature-branch pushes to go unverified: the workflow's
push trigger is main-only, and the feature branch previously had no PR.


## V8 diagnostic CLI error-message boundary (2026-12-28)

The first complete frontend CI run passed the Node-native typecheck, focused
V8 diagnostic tests, integration regressions, and the full configured Vitest
suite (379 files passed, 3 skipped; 4,502 tests passed, 8 skipped). ESLint
then rejected the diagnostic CLI's local
`error instanceof Error ? error.stack : String(error)` conversion
at the fatal-error boundary.

The generalized defect class is duplicate unknown-to-message policy: an
arbitrary thrown value is converted to display text outside the canonical
boundary, allowing subtly divergent conversions and bypassing the repository
contract. The type discipline is to accept `unknown` at the boundary
and delegate conversion to `errorToMessage(unknown): string` while
retaining owner-specific context and process exit policy. The diagnostic now
imports `../src/lib/error-message` and passes the unknown error to
`errorToMessage`.

The operational lapse was not running ESLint in the pre-commit verification
sequence; the prior focused typecheck/test and full suite did not enforce this
source-level boundary. The repository PR workflow now runs ESLint before the
production build, and the change is pushed to the existing draft PR for a
full rerun.


## NodeNext module-specifier correction (2026-12-28)

The follow-up CI run verified that the shared error-message helper import must use an explicit .js module specifier under the NodeNext module resolution contract, even though the resolved source file is TypeScript. The import has been corrected from ../src/lib/error-message to ../src/lib/error-message.js.

The generalized failure class is a module specifier that names a source module without satisfying the runtime module-resolution contract represented by the TypeScript compiler options. The boundary type is NodeNext's extension-bearing module specifier; the compiler rejects a specifier that cannot be honored by that resolution mode. The operational lapse was copying the extensionless frontend source import style into a Node-native script without checking its distinct compiler configuration.

The new workflow run passed the focused diagnostic tests, but stopped at the Node-native typecheck on this import diagnostic; later checks were skipped. The extension correction is pushed for another complete CI run.


## Native TypeScript runtime import correction (2026-12-28)

Reviewing tsconfig.node-native.json clarified that this command runs the diagnostic TypeScript source directly under Node 26 and explicitly enables allowImportingTsExtensions. The .js specifier suggested by NodeNext's TypeScript resolver would typecheck but would not identify the source file that Node's native TypeScript loader must execute. The import is therefore corrected to the explicit source path ../src/lib/error-message.ts.

The generalized class is a compile-time/runtime module-identity mismatch: a specifier can satisfy TypeScript's source substitution while naming no runtime file. The contract is a source extension that the native Node loader can honor, and the tsconfig's allowImportingTsExtensions option expresses that contract. The operational lapse was fixing the compiler's suggested extension without validating the command's direct-TS runtime model. The .ts import is now consistent with both the typecheck mode and execution mode.

The previous c5fd6ce commit contains the intermediate .js correction; it remains in history. This addendum records the superseding correction rather than rewriting the worklog. The updated command must pass CI before the import boundary is considered verified.


## Per-capture error projection uses shared message boundary (2026-12-28)

The second lint run showed that the same duplicated unknown-to-message conversion remained in the per-capture catch boundary inside buildDiagnostic. The previous correction had changed only the fatal CLI catch, not the capture-local conversion. Both boundaries now delegate to errorToMessage(error), while retaining their owners' distinct behavior: a failed sidecar becomes a per-capture error record; an unrecoverable CLI failure is written to stderr and sets the process exit code.

The generalized defect is duplicated representation conversion at multiple ownership boundaries, not one offending ternary. The operational lapse was a one-occurrence edit followed by insufficient source-wide search for equivalent conversions. The source-wide scan after this correction reports no remaining instanceof Error or String(error) conversions in this script. The CI lint rule and complete test suite remain the verification gates; this change has not yet been rerun in CI.


## CI verification after typed projection and error-boundary corrections (2026-12-28)

GitHub Actions workflow run #829 (run ID 52228023431) completed successfully for branch feat/741-native-profiler-window-attribution at commit 06145510cca0ac263d2cb2d27d320ff0dcf4313a, PR #743. The run verifies the finalized V8 diagnostic result projection, the shared errorToMessage boundary at both CLI failure paths, and its explicit .ts module specifier under the NodeNext/native-TS execution contract.

All workflow steps passed: generated Workspace document contract; frontend Vue/TypeScript typecheck; Node-native TypeScript typecheck; focused V8 diagnostic tests (3 tests); vmThreads and vmForks User Timing regressions; request-counter contract; Intlify VM teardown witness; full configured Vitest suite (379 files passed, 3 skipped; 4,502 tests passed, 8 skipped); ESLint; and production build. No CI steps were skipped. The PR remains a draft because the real c3 V8 clock reconstruction and attribution evidence still require review; this green CI result does not admit production workload-scoped Chromium CPU attribution.


## Statistical native-profiler attribution close-out (2026-12-28)

### Decision

The answer to the remaining #741 question is **yes**: the existing c3 captures support statistically meaningful workload-scoped stack-sample attribution for the equivalent tree-expansion workload in Chrome and Firefox. The campaign need not be repeated. The task is to rank and compare the work represented by sampled stacks inside the already-measured workload windows, not to recover per-invocation execution times or clock-cycle-resolved accounting.

### Why the existing evidence is sufficient

The c3 campaign has four admitted tree captures per browser and two complete ABBA blocks. The tree workload witnesses are equivalent across browsers, and each capture contains five independently marked workload windows.

- **Chromium/V8:** the four retained V8 diagnostics reconstruct 41,584–42,250 samples per profile. Each of the five approximately 800 ms workload windows contains 6,003–6,228 samples. The signed-delta streams contain 1,427–1,516 negative deltas per profile and 154,401–180,200 μs of cumulative backwards steps. The diagnostic retains those values and timestamp regressions. Across 702–725 chunks per profile, the reconstructed final sample precedes its containing ProfileChunk trace timestamp; chunk residual medians are 169–173 μs and p90s are approximately 199–205 μs. This is enough temporal correspondence to classify the sampled stacks statistically by the five workload intervals.
- **Firefox/Gecko:** each of the four Web Content / GeckoMain profiles contains 9,248–9,550 samples and all five workload start/end marks. The child-process-to-root clock offsets are 959.839–979.932 ms, and the aligned thread sample timelines enclose every workload window. The existing profile data therefore provides both the workload marks and the corresponding sampled stacks in the process/thread that executes the page workload.
- **Cross-browser control:** both browsers ran the same admitted tree workload on the same host, with matching structural witnesses, viewport and ABBA ordering. The keyboard-autorepeat task is intentionally not used for equal-work CPU comparison.

The evidence does not establish a universal browser winner or explain every SPA phase difference by itself. It does establish that time can be allocated to sampled functions within the equivalent tree workload well enough to identify and prioritize hotspots in each engine.

### Attribution contract

A profiler timestamp delta and an execution-time estimate are different quantities. V8 `timeDeltas` are signed adjacent-sample timestamp differences. The V8 producer records them from its monotonic sample timestamps; the trace's Profile/ProfileChunk timestamps are in the translated trace clock. The diagnostic preserves signed differences while reconstructing sample chronology. Negative deltas are not converted into zero-duration samples, discarded, or treated as parse failures merely because they are negative.

For each admitted workload window, the analysis selects the reconstructed stack samples whose timestamps fall inside the half-open User Timing interval. The per-window estimator is:

`estimated function share = function stack-sample count / selected stack-sample count`

`estimated function time = estimated function share × measured User Timing window duration`

Equivalently, each selected sample receives an equal statistical weight of `window duration / selected sample count`. The output labels these values as estimates. They are useful for identifying relative hot functions within the workload; they are not exact function wall-clock durations, individual invocation costs, or profiler-cycle timings. Inclusive estimates intentionally overlap along the stack and must not be summed across parent and child frames.

Firefox and Chromium expose different native profiler formats and stack taxonomies. Compare the workload-scoped function/category shares within each browser and use the cross-browser comparison to identify where equivalent application work is represented as expensive. Keep SPA User Timing phase durations separate from native sampled-stack attribution. GC markers and GC phase events remain a distinct evidence class; marker names or sample counts alone do not become pause durations.

Format references used by the decoder:
- V8 producer and clock conversion: https://chromium.googlesource.com/v8/v8/+/main/src/profiler/profile-generator.cc
- DevTools sampling-profile interpretation: https://chromium.googlesource.com/devtools/devtools-frontend/+/main/front_end/panels/timeline/docs/profile_calls.md
- DevTools Profiler protocol: https://chromedevtools.github.io/devtools-protocol/tot/Profiler/

### Defect classification and correction

**(a) Generalized defect class:** a signed timestamp difference was represented and consumed as though it were a non-negative duration. That conflation made a valid negative sample-to-sample difference look like an invalid profile record and encouraged clamping it to zero. It could therefore destroy chronology at exactly the boundary where a workload-scoped comparison needed the sample sequence.

**Type discipline:** `SignedSampleTimeDeltaUs` remains distinct from the independently measured workload duration and from the derived non-negative statistical sample weight. Signed deltas are only accumulated to reconstruct sample timestamps. Workload-time allocation is derived from sample counts and the validated User Timing interval; the signed value never enters a duration or weight field. Invalid representations, missing arrays and length mismatches still reject the sequence fail-closed.

**(b) Operational lapse:** the initial analyzer tests only used positive sample deltas, and the production summary used the delta as a duration weight. The c3 diagnostic had already preserved negative values, but that information was not carried through the production analyzer's attribution boundary. A positive-only fixture gave false confidence that the two concepts were interchangeable.

The analyser now counts negative deltas and timestamp regressions without rejecting the profile, preserves the reconstructed sequence, and derives per-window function estimates from equal sample shares of the independent workload duration. Regression coverage includes a real signed-sequence shape, a timestamp regression, and an assertion that the output uses the measured window duration rather than signed deltas as weights.

### Tool boundary and verification

All issue-specific analyzer code is grouped under `frontend/tools/issue-734-attribution/`; its unit tests live under `frontend/tests/unit/tools/issue-734-attribution/`. The tools consume external capture directories and are not imported by the SPA. Raw profiles, traces, sidecars and campaign logs remain outside Git. The production instrumentation and benchmark-only store lifecycle changes are inventoried separately in `docs/worklog/2026-12-28-issue-734-production-instrumentation-removal-register.md`; they are not silently removed by this close-out.

The c3 clock diagnostic and the profile summaries described above were already collected. This close-out does not claim that raw c3 profiles were copied into the repository or that a fresh capture was performed. The analyser can be run against the retained external c3 directory to materialize the per-window function tables when those local artifacts are available. No keyboard-parity detour or additional browser campaign is part of this decision.


## Tool relocation typecheck correction (2026-12-28)

The first CI run after isolating the attribution tools failed at the strict Node-native TypeScript check before running tests. It found two relocation/contract defects:

1. The moved analyzer retained one `../src/lib/error-message.ts` module specifier from its former `scripts/` location. Its new `tools/issue-734-attribution/` location requires `../../src/lib/error-message.ts`.
2. The summarizer returned `workloadWindowDurationMs: number | null` for both whole-profile and workload-window calls. The workload result type requires a measured duration, but the shared nullable signature did not express that refinement.

The type correction now uses overloads: a call with a validated `ChromiumTraceWorkloadWindow` returns a summary whose workload duration is non-null; a whole-profile call with `null` returns a summary whose workload duration is explicitly unavailable. This keeps the two evidence shapes distinct at the signature boundary rather than asserting or casting a value after the call.

The operational lapse was not running the Node-native typecheck after the path move and after changing the summary result contract. CI caught it before test execution. The corrected commit is pushed for a complete workflow rerun; no tests, lint or production build are claimed from the failed run.


## Moved-tool test consumer correction (2026-12-28)

The second post-relocation CI run passed the Node-native typecheck but failed in the full Vitest suite. Two existing tests still resolved moved modules from their former locations: `browser-provenance.test.ts` imported the analyzer-only helper from `src/composables/perf/`, and `perf-owned-child-process.test.ts` loaded the old analyzer and CLI paths. The implementation and module contracts were correct; those test consumers had not been included in the relocation edit set.

The imports and URL literals are now redirected to `tools/issue-734-attribution/`. The retirement register was also extended with the remaining production integration points found by a full source-patch survey: the ephemeral option on `loadSgfFile`, the lease refusal surfaced by `useCloseBoardGuard`, the issue-only compatibility export, the generic scenario teardown adaptation and the existing close-at-scale caller's typed-result adaptation. The latter is API fallout, not a new instrumentation point.

The operational lapse was treating the analyzer's direct tests as the complete relocation consumer set; existing tests outside the analyzer directory were not included in the search. This correction updates those dependent consumers rather than restoring duplicate modules at the old locations. The new CI run must verify the complete suite.


## Issue-only SPA scenario source isolation (2026-12-28)

The issue-specific scenario implementation is now grouped under `frontend/src/composables/perf/issue-734/`: keyboard stimulus/pass, tree expansion scenario, their common fixture/lifecycle support, DOM/tree witnesses, typed failure boundary, and opt-in keybinding dispatch observer. The scenario registry and the two shared production owners still import or call into this directory, but no issue-specific workload implementation remains scattered at the generic `perf/` root or under `src/lib` / `src/engine`.

This directory remains part of application source because the dev-only scenario harness executes it in the SPA. Its runtime installation is still gated by `import.meta.env.DEV`; the underlying shared production hooks are documented individually in the removal register. The independent Node analyser/CLI and V8 clock diagnostic remain in `frontend/tools/issue-734-attribution/`, outside the application source.

The relocation updates the registry, keybinding dispatcher, integration/unit test imports and tree-witness ownership. It does not remove any instrumentation or change the production keyboard/rAF semantics. This is a containment boundary for eventual retirement, not a claim that the remaining shared production seams have already been removed.


## Issue-only SPA source relocation typecheck correction (2026-12-28)

The first CI run after grouping the issue-specific SPA modules under `src/composables/perf/issue-734/` failed the Vue TypeScript check. The automated relative-path rewrite applied overlapping textual replacements: a second `./types` replacement matched the suffix of the already rewritten `../../../types` path, and the same issue changed the tree-witness import into `.././tree-layout-witness`. The unresolved tree-witness import also caused secondary missing-property errors on its exported witness type.

The relative imports are now corrected explicitly: the four scenario files import `../../../types`, and the two DOM/tree witness consumers import `./tree-layout-witness` from their shared issue directory. The failure was a relocation-edit defect, not a change to the workload contract. The workflow must rerun on this correction; no later tests are claimed from the failed run.


## Complete Issue #734 toolchain isolation (2026-12-28)

The dedicated `frontend/tools/issue-734-attribution/` directory now owns all Issue #734-only Node entrypoints and policy code as well as the #741 analysis tools: the ABBA capture producer, typed campaign outcome policy, native-profile analyzer, browser-provenance decoder and V8 clock diagnostic. Shared capture substrate remains under `frontend/scripts/` (owned child-process isolation, X11 inspection, Chrome/Firefox capture adapters and capture-host identity), because those helpers are reusable infrastructure rather than Issue #734 policy.

The package scripts and strict Node-native TypeScript project point to the dedicated directory. The capture producer still resolves the frontend root from its own location and addresses shared capture helpers through their explicit `scripts/` paths. Its output remains external to Git. This closes the remaining generic-scripts-root leakage of Issue #734-specific tooling; the SPA workload modules are separately grouped under `src/composables/perf/issue-734/`.


## Final-suite stale mock/reference correction (2026-12-28)

After the source relocation passed both TypeScript projects and the focused attribution tests, the full Vitest suite found three stale consumers of the old `treeScreenWitness` module path. Two unit tests imported the previous path. The #739 keyboard integration test also mocked the old path via a literal `vi.mock(...)` string; because that mock no longer matched the imported module, the test executed the real DOM witness in its non-rendering harness and failed with zero visible TreeWidgets. This is not a change to the workload witness or a reproduced browser defect.

**Generalized failure class:** module relocations leave non-import module identifiers (especially mock registrations and path strings) outside the compiler's ordinary import graph.

**Type discipline:** the integration mock now uses Vitest's `vi.mock(import('...'), importOriginal => ...)` form so the mocked module specifier is an import expression checked as part of the module graph. The two unit tests import the relocated module path directly.

**Operational lapse:** the relocation review covered source imports and direct test imports but did not search all test harness mock registrations and path literals. The full suite exposed the missed references. The correction updates those consumers and preserves the test's intentional DOM witness mock; it does not weaken the test or bypass the actual workload.
