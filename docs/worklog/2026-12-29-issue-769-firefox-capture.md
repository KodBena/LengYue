# Issue #769 — generic Firefox profiler capture

_2026-12-29_

## Scope

Preserve the Firefox native startup/shutdown profiler as a generic developer capture entry point. The runner consumes the existing DEV-only `window.__perfScenario` registry, as the Chromium capture driver does. It does not import the old issue-specific keyboard/tree scenario UI or the privileged #745 memory-report path.

## Execution and isolation contract

- Launch a fresh Firefox process, with a fresh Playwright BrowserContext acquired through the shared `OwnedBenchmarkBrowserSession` capability.
- By default reject mutations under `/documents/**` with HTTP 403; do not report blocked writes as successful. `--persist` is the explicit opt-out. The write guard applies only to the owned context. Backend reads, other API routes, and the configured engine WebSocket remain live; this is not a closed API sandbox.
- Set `MOZ_PROFILER_STARTUP=1` and an absolute `MOZ_PROFILER_SHUTDOWN` path. Clear inherited profiler startup options and `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS` so this runner does not inherit profile configuration or privileged Remote Agent access from its environment.
- Close the owned context and Firefox process before reading the native profile. Require a non-empty file and valid top-level JSON object; do not normalize or hard-code a Gecko profile schema.
- Write a small capture sidecar with browser/version, selected scenario, write-protection mode, completion/failure, and profile-integrity evidence. The `valid` field describes profile/capture usability; a failed best-effort engine-disconnect hook remains recorded and keeps the CLI exit non-zero, but does not invalidate an otherwise complete profile after context/browser shutdown. Raw profile and sidecar default outside the repository under the user's capture directory.

Firefox profiles contain process startup through shutdown, not an isolated scenario interval. Use the existing scenario User Timing marks to identify workload windows. The runner does not claim CDP trace equivalence or equivalent profiler overhead across Chromium and Gecko.

## Deferred work

The historical #734 Firefox runner also contains scenario-specific browser API policy, keyboard/tree UI coupling, and privileged #745 memory-report machinery. They are intentionally not imported here. The tree workload and TreeWidget phase instrumentation remain behind #757's rooted-graph contract and the subsequent tree measurement review. The previous cross-browser keyboard event-count caveat remains scoped context, not a workload-equivalence acceptance criterion.
