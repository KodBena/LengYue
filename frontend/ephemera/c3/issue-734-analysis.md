# Issue #734 capture analysis

Generated: 2026-12-28T02:01:18.736Z
Input: `/home/bork/w/capture_output/c3`

## Campaign execution

Status: **completed**. Completed tasks: 17/17.
Manifest: `/home/bork/w/capture_output/c3/campaign-manifest.json`
Producer stdout: `logs/producer.stdout.log`
Producer stderr: `logs/producer.stderr.log`

| Task | Kind | Browser | Scenario | Status | Exit | Diagnostics |
| --- | --- | --- | --- | --- | ---: | --- |
| 001-node-baseline | node-baseline | — | — | succeeded | 0 | logs/001-node-baseline.stdout.log<br>logs/001-node-baseline.stderr.log<br>logs/001-node-baseline.events.jsonl |
| 002-keyboard-autorepeat-block-1-chromium | browser-capture | chromium | keyboard-autorepeat | succeeded | 0 | logs/002-keyboard-autorepeat-block-1-chromium.stdout.log<br>logs/002-keyboard-autorepeat-block-1-chromium.stderr.log<br>logs/002-keyboard-autorepeat-block-1-chromium.events.jsonl |
| 003-keyboard-autorepeat-block-1-firefox | browser-capture | firefox | keyboard-autorepeat | succeeded | 0 | logs/003-keyboard-autorepeat-block-1-firefox.stdout.log<br>logs/003-keyboard-autorepeat-block-1-firefox.stderr.log<br>logs/003-keyboard-autorepeat-block-1-firefox.events.jsonl |
| 004-keyboard-autorepeat-block-1-firefox | browser-capture | firefox | keyboard-autorepeat | succeeded | 0 | logs/004-keyboard-autorepeat-block-1-firefox.stdout.log<br>logs/004-keyboard-autorepeat-block-1-firefox.stderr.log<br>logs/004-keyboard-autorepeat-block-1-firefox.events.jsonl |
| 005-keyboard-autorepeat-block-1-chromium | browser-capture | chromium | keyboard-autorepeat | succeeded | 0 | logs/005-keyboard-autorepeat-block-1-chromium.stdout.log<br>logs/005-keyboard-autorepeat-block-1-chromium.stderr.log<br>logs/005-keyboard-autorepeat-block-1-chromium.events.jsonl |
| 006-keyboard-autorepeat-block-2-chromium | browser-capture | chromium | keyboard-autorepeat | succeeded | 0 | logs/006-keyboard-autorepeat-block-2-chromium.stdout.log<br>logs/006-keyboard-autorepeat-block-2-chromium.stderr.log<br>logs/006-keyboard-autorepeat-block-2-chromium.events.jsonl |
| 007-keyboard-autorepeat-block-2-firefox | browser-capture | firefox | keyboard-autorepeat | succeeded | 0 | logs/007-keyboard-autorepeat-block-2-firefox.stdout.log<br>logs/007-keyboard-autorepeat-block-2-firefox.stderr.log<br>logs/007-keyboard-autorepeat-block-2-firefox.events.jsonl |
| 008-keyboard-autorepeat-block-2-firefox | browser-capture | firefox | keyboard-autorepeat | succeeded | 0 | logs/008-keyboard-autorepeat-block-2-firefox.stdout.log<br>logs/008-keyboard-autorepeat-block-2-firefox.stderr.log<br>logs/008-keyboard-autorepeat-block-2-firefox.events.jsonl |
| 009-keyboard-autorepeat-block-2-chromium | browser-capture | chromium | keyboard-autorepeat | succeeded | 0 | logs/009-keyboard-autorepeat-block-2-chromium.stdout.log<br>logs/009-keyboard-autorepeat-block-2-chromium.stderr.log<br>logs/009-keyboard-autorepeat-block-2-chromium.events.jsonl |
| 010-tree-expand-collapse-block-1-chromium | browser-capture | chromium | tree-expand-collapse | succeeded | 0 | logs/010-tree-expand-collapse-block-1-chromium.stdout.log<br>logs/010-tree-expand-collapse-block-1-chromium.stderr.log<br>logs/010-tree-expand-collapse-block-1-chromium.events.jsonl |
| 011-tree-expand-collapse-block-1-firefox | browser-capture | firefox | tree-expand-collapse | succeeded | 0 | logs/011-tree-expand-collapse-block-1-firefox.stdout.log<br>logs/011-tree-expand-collapse-block-1-firefox.stderr.log<br>logs/011-tree-expand-collapse-block-1-firefox.events.jsonl |
| 012-tree-expand-collapse-block-1-firefox | browser-capture | firefox | tree-expand-collapse | succeeded | 0 | logs/012-tree-expand-collapse-block-1-firefox.stdout.log<br>logs/012-tree-expand-collapse-block-1-firefox.stderr.log<br>logs/012-tree-expand-collapse-block-1-firefox.events.jsonl |
| 013-tree-expand-collapse-block-1-chromium | browser-capture | chromium | tree-expand-collapse | succeeded | 0 | logs/013-tree-expand-collapse-block-1-chromium.stdout.log<br>logs/013-tree-expand-collapse-block-1-chromium.stderr.log<br>logs/013-tree-expand-collapse-block-1-chromium.events.jsonl |
| 014-tree-expand-collapse-block-2-chromium | browser-capture | chromium | tree-expand-collapse | succeeded | 0 | logs/014-tree-expand-collapse-block-2-chromium.stdout.log<br>logs/014-tree-expand-collapse-block-2-chromium.stderr.log<br>logs/014-tree-expand-collapse-block-2-chromium.events.jsonl |
| 015-tree-expand-collapse-block-2-firefox | browser-capture | firefox | tree-expand-collapse | succeeded | 0 | logs/015-tree-expand-collapse-block-2-firefox.stdout.log<br>logs/015-tree-expand-collapse-block-2-firefox.stderr.log<br>logs/015-tree-expand-collapse-block-2-firefox.events.jsonl |
| 016-tree-expand-collapse-block-2-firefox | browser-capture | firefox | tree-expand-collapse | succeeded | 0 | logs/016-tree-expand-collapse-block-2-firefox.stdout.log<br>logs/016-tree-expand-collapse-block-2-firefox.stderr.log<br>logs/016-tree-expand-collapse-block-2-firefox.events.jsonl |
| 017-tree-expand-collapse-block-2-chromium | browser-capture | chromium | tree-expand-collapse | succeeded | 0 | logs/017-tree-expand-collapse-block-2-chromium.stdout.log<br>logs/017-tree-expand-collapse-block-2-chromium.stderr.log<br>logs/017-tree-expand-collapse-block-2-chromium.events.jsonl |

## Analysis gate

Full campaign admissible: producer ledger, sidecars, SPA workloads, fixed-cursor presentation witnesses, native profiles, ABBA blocks, and baseline evidence passed.
Independent SPA evidence: **admitted** (16/16 capture summaries admitted).
Native profiler evidence: **admitted** (16/16 raw profiles/traces admitted).
Fixed-cursor TreeWidget presentation evidence: **admitted** (8/8 keyboard captures admitted).


## Capture admission

| Browser | Mode | X11 display witness | Scenario | Overall | Sidecar | SPA evidence | Presentation milestone | Native analysis | Artefact | Reason(s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-52-25-022Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-53-11-116Z-270597.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-53-53-388Z-270899.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-54-35-519Z.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-55-22-145Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-56-08-392Z-271619.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-56-50-814Z-271903.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-57-33-148Z.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-58-19-743Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-59-01-730Z.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-59-14-752Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | tree-expand-collapse-2026-12-28T01-59-56-859Z.json | — |

## Browser presentation observations

Browser Screen API and outer-window dimensions are retained as per-capture observations, not workload identity. Cross-browser workload equality uses the attested host X11 display/output geometry and the actual page viewport; a browser Screen API difference alone does not establish different application work.

| Browser | Capture | Host X11 framebuffer | Browser Screen API | Outer window | Page viewport |
| --- | --- | --- | --- | --- | --- |
| chromium | keyboard-autorepeat-2026-12-28T01-52-25-022Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| firefox | keyboard-autorepeat-2026-12-28T01-53-11-116Z-270597.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| firefox | keyboard-autorepeat-2026-12-28T01-53-53-388Z-270899.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| chromium | keyboard-autorepeat-2026-12-28T01-54-35-519Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| chromium | keyboard-autorepeat-2026-12-28T01-55-22-145Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| firefox | keyboard-autorepeat-2026-12-28T01-56-08-392Z-271619.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| firefox | keyboard-autorepeat-2026-12-28T01-56-50-814Z-271903.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| chromium | keyboard-autorepeat-2026-12-28T01-57-33-148Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | 1280×800 | 1280×800 | 1282×831 | 1280×720 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | 1280×800 | 1280×720 | 1288×805 | 1280×720 |

The host X11 framebuffer is measured independently with XRandR. window.screen is a browser-exposed API value and may reflect browser-context emulation; it is not interchangeable with host output geometry or window.innerWidth/window.innerHeight.

## Workload equivalence

| Scenario | Comparable | Captures | Browsers | Reason(s) |
| --- | --- | ---: | --- | --- |
| keyboard-autorepeat | no | 8 | chromium, firefox | One or more captures lack a complete, internally equivalent workload summary. |
| tree-expand-collapse | yes | 8 | chromium, firefox | — |
The timed-autorepeat result is an input-path characterization, not an equivalent fixed-command application workload. The comparator remains false unless processed command/path witnesses actually match.

## Synthetic timed-autorepeat input path

| Browser | Capture | Requested | Delivered / claimed | Handler / steps (median) | Coalescing (median) | Inter-arrival median / p90 (ms) | Dispatch median (ms) | Schedule offset median / p90 (ms) | Repeat stability |
| --- | --- | --- | --- | --- | --- | --- | ---: | --- | --- |
| chromium | keyboard-autorepeat-2026-12-28T01-52-25-022Z.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 172 / 172 | 0.429 | 25.900 / 26.100 | 0.100 | 11.945 / 12.490 | variable |
| firefox | keyboard-autorepeat-2026-12-28T01-53-11-116Z-270597.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 180 / 180 | 0.402 | 26.000 / 26.000 | 0.000 | 13.194 / 14.323 | variable |
| firefox | keyboard-autorepeat-2026-12-28T01-53-53-388Z-270899.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 179 / 179 | 0.405 | 26.000 / 26.000 | 0.000 | 13.419 / 14.258 | variable |
| chromium | keyboard-autorepeat-2026-12-28T01-54-35-519Z.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 163 / 163 | 0.458 | 25.800 / 25.900 | 0.100 | 11.971 / 12.597 | variable |
| chromium | keyboard-autorepeat-2026-12-28T01-55-22-145Z.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 169 / 169 | 0.439 | 25.600 / 25.700 | 0.100 | 12.081 / 12.771 | variable |
| firefox | keyboard-autorepeat-2026-12-28T01-56-08-392Z-271619.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 178 / 178 | 0.409 | 26.000 / 26.000 | 0.000 | 13.226 / 13.613 | variable |
| firefox | keyboard-autorepeat-2026-12-28T01-56-50-814Z-271903.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 179 / 179 | 0.405 | 26.000 / 26.000 | 0.000 | 13.194 / 13.935 | variable |
| chromium | keyboard-autorepeat-2026-12-28T01-57-33-148Z.isolation.json | 195 ms / 62 Hz (301 keydowns) | 301 / 301 | 173 / 173 | 0.425 | 25.700 / 26.000 | 0.100 | 12.168 / 12.465 | variable |

Delivered, claimed, invoked, and processed counts are separate stages. Inter-arrival describes observed delivery; it is not the requested cadence. The original campaign predates schedule-offset recording, so its dispatch offset is explicitly unavailable.

## Fixed-cursor TreeWidget presentation milestone

This is a fixed-command output observation after the timed-autorepeat samples. Each browser navigates to the same midpoint mainline node with `nav.goTo`, waits for Vue flush and two animation frames, then measures rendered node-circle geometry against the TreeWidget scrollport, clipping ancestors and page viewport.

A visible line is defined as a mainline node whose rendered circle centre lies inside the measured effective clip. Partially intersecting and fully contained circles are reported separately. Mainline indices are root-based (the root is index 0). This output witness is independent of timed-autorepeat workload equivalence.

| Browser | Capture | Evidence | Page viewport | Tree scrollport | Effective clip | Orientation / cell (px) | Cursor / target index | Visible centres | Partially intersecting | Fully visible | Target visible | Scroll offset (px) | Time to two-frame observation (ms) | Tree nodes / edges / checksum |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---: | --- |
| chromium | keyboard-autorepeat-2026-12-28T01-52-25-022Z.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 39.70 | 302 / 301 / 7ccb08d275a3ccfa |
| firefox | keyboard-autorepeat-2026-12-28T01-53-11-116Z-270597.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 44.00 | 302 / 301 / 7ccb08d275a3ccfa |
| firefox | keyboard-autorepeat-2026-12-28T01-53-53-388Z-270899.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 39.00 | 302 / 301 / 7ccb08d275a3ccfa |
| chromium | keyboard-autorepeat-2026-12-28T01-54-35-519Z.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 40.90 | 302 / 301 / 7ccb08d275a3ccfa |
| chromium | keyboard-autorepeat-2026-12-28T01-55-22-145Z.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 39.80 | 302 / 301 / 7ccb08d275a3ccfa |
| firefox | keyboard-autorepeat-2026-12-28T01-56-08-392Z-271619.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 43.00 | 302 / 301 / 7ccb08d275a3ccfa |
| firefox | keyboard-autorepeat-2026-12-28T01-56-50-814Z-271903.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 39.00 | 302 / 301 / 7ccb08d275a3ccfa |
| chromium | keyboard-autorepeat-2026-12-28T01-57-33-148Z.isolation.json | admitted | 1280×720 | 59×580 | 59×580 | vertical / 24 | 150 / 150 | 25 [138, 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161, 162] | 138, 162 | 139, 140, 141, 142, 143, 144, 145, 146, 147, 148, 149, 150, 151, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161 | yes | 0×3328 | 39.80 | 302 / 301 / 7ccb08d275a3ccfa |

The elapsed time is measured from the fixed navigation command until the post-flush, two-frame DOM observation. It is not browser process startup/shutdown time or an isolated CPU/paint duration. Compare page viewport, scrollport/effective clip, orientation, cell size, graph and tree-layout witnesses before attributing a visible-line difference to a browser engine.

## SPA User Timing distributions

| Browser | Capture | Phase | Cycles | Median (ms) | p90 (ms) |
| --- | --- | --- | ---: | ---: | ---: |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | collapseDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | collapseTwoFrameMs | 50 | 12.900 | 13.900 |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | collapseVueFlushMs | 50 | 22.800 | 24.600 |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | expandDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | expandTwoFrameMs | 50 | 12.600 | 13.100 |
| chromium | tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json | expandVueFlushMs | 50 | 23.900 | 26.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | collapseDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | collapseTwoFrameMs | 50 | 12.900 | 13.900 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | collapseVueFlushMs | 50 | 22.800 | 24.000 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | expandDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | expandTwoFrameMs | 50 | 12.100 | 13.000 |
| chromium | tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json | expandVueFlushMs | 50 | 23.900 | 25.400 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | collapseDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | collapseTwoFrameMs | 50 | 12.800 | 13.900 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | collapseVueFlushMs | 50 | 22.900 | 24.500 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | expandDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | expandTwoFrameMs | 50 | 12.600 | 13.700 |
| chromium | tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json | expandVueFlushMs | 50 | 23.700 | 25.400 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | collapseDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | collapseTwoFrameMs | 50 | 12.800 | 13.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | collapseVueFlushMs | 50 | 23.100 | 24.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | expandDispatchMs | 50 | 0.100 | 0.200 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | expandTwoFrameMs | 50 | 11.900 | 12.800 |
| chromium | tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json | expandVueFlushMs | 50 | 24.100 | 25.500 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | collapseDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | collapseTwoFrameMs | 50 | 15.000 | 17.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | collapseVueFlushMs | 50 | 23.000 | 27.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | expandDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | expandTwoFrameMs | 50 | 13.000 | 15.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json | expandVueFlushMs | 50 | 26.000 | 28.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | collapseDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | collapseTwoFrameMs | 50 | 16.000 | 17.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | collapseVueFlushMs | 50 | 24.000 | 26.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | expandDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | expandTwoFrameMs | 50 | 13.000 | 16.000 |
| firefox | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json | expandVueFlushMs | 50 | 25.000 | 31.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | collapseDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | collapseTwoFrameMs | 50 | 15.000 | 17.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | collapseVueFlushMs | 50 | 23.000 | 27.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | expandDispatchMs | 50 | 0.000 | 0.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | expandTwoFrameMs | 50 | 14.000 | 16.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json | expandVueFlushMs | 50 | 26.000 | 28.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | collapseDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | collapseTwoFrameMs | 50 | 14.000 | 15.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | collapseVueFlushMs | 50 | 24.000 | 27.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | expandDispatchMs | 50 | 0.000 | 1.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | expandTwoFrameMs | 50 | 12.000 | 14.000 |
| firefox | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json | expandVueFlushMs | 50 | 27.000 | 29.000 |

## Native profiler phase distributions

| Scenario | Browser | Phase | n | Median (ms) | p90 (ms) |
| --- | --- | --- | ---: | ---: | ---: |
| tree-expand-collapse | chromium | sample-1 | 4 | 800.067 | 800.950 |
| tree-expand-collapse | chromium | sample-2 | 4 | 799.869 | 800.309 |
| tree-expand-collapse | chromium | sample-3 | 4 | 799.476 | 800.606 |
| tree-expand-collapse | chromium | sample-4 | 4 | 800.289 | 802.468 |
| tree-expand-collapse | chromium | sample-5 | 4 | 799.312 | 801.568 |
| tree-expand-collapse | firefox | sample-1 | 4 | 813.148 | 839.959 |
| tree-expand-collapse | firefox | sample-2 | 4 | 813.394 | 866.700 |
| tree-expand-collapse | firefox | sample-3 | 4 | 799.827 | 800.216 |
| tree-expand-collapse | firefox | sample-4 | 4 | 799.770 | 800.271 |
| tree-expand-collapse | firefox | sample-5 | 4 | 799.570 | 826.188 |

## Memory and garbage-collection evidence

### chromium / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-52-25-022Z.json)

Heap and DOM counters are kept process-scoped:
- PID 270504: n=6877, JS heap median/p90=63997044/90987824 bytes, first-to-last delta=28214972 bytes, peak=122183536 bytes.
- MajorGC PID 270504: n=4, duration median/p90=6.161/6.979 ms; heap before/after median=64426032/25736976 bytes.
- MinorGC PID 270504: n=75, duration median/p90=0.964/1.52 ms; heap before/after median=73119400/32885704 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 270504 V8.GCHandleGCRequest: n=4, median/p90=6.212/7.013 ms.
- PID 270504 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GCMarkTransitiveClosureFixpoint: n=80, median/p90=0.012/0.019 ms.
- PID 270504 V8.GCReachTransitiveClosureWithEmbedder: n=84, median/p90=0.005/0.01 ms.
- PID 270504 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=4, median/p90=0.008/2.45 ms.
- PID 270504 V8.GC_BACKGROUND_UNPARK: n=3, median/p90=1.605/3.338 ms.
- PID 270504 V8.GC_CONSERVATIVE_STACK_SCANNING: n=4, median/p90=0.002/0.003 ms.
- PID 270504 V8.GC_HEAP_DUMP_STATISTICS: n=79, median/p90=0.002/0.003 ms.
- PID 270504 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=4, median/p90=0.068/0.094 ms.
- PID 270504 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=8, median/p90=0.009/0.184 ms.
- PID 270504 V8.GC_HEAP_EPILOGUE: n=79, median/p90=0.005/0.006 ms.
- PID 270504 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=79, median/p90=0.004/0.005 ms.
- PID 270504 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=79, median/p90=0.008/0.011 ms.
- PID 270504 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=79, median/p90=0.005/0.012 ms.
- PID 270504 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=4, median/p90=0.004/0.004 ms.
- PID 270504 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=4, median/p90=0.006/0.009 ms.
- PID 270504 V8.GC_HEAP_PROLOGUE: n=79, median/p90=0.002/0.003 ms.
- PID 270504 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=79, median/p90=0.002/0.003 ms.
- PID 270504 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 270504 V8.GC_MARK_COMPACTOR: n=4, median/p90=5.989/6.816 ms.
- PID 270504 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=8, median/p90=0.903/1.076 ms.
- PID 270504 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=10, median/p90=0.127/0.189 ms.
- PID 270504 V8.GC_MC_BACKGROUND_MARKING: n=87, median/p90=0.059/15.044 ms.
- PID 270504 V8.GC_MC_BACKGROUND_SWEEPING: n=30, median/p90=0.016/4.116 ms.
- PID 270504 V8.GC_MC_CLEAR: n=4, median/p90=0.934/1.204 ms.
- PID 270504 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=4, median/p90=0.064/0.096 ms.
- PID 270504 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=4, median/p90=0.002/0.003 ms.
- PID 270504 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=4, median/p90=0.002/0.002 ms.
- PID 270504 V8.GC_MC_CLEAR_JOIN_JOB: n=4, median/p90=0.733/0.988 ms.
- PID 270504 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=4, median/p90=0.003/0.003 ms.
- PID 270504 V8.GC_MC_CLEAR_MAPS: n=4, median/p90=0.065/0.071 ms.
- PID 270504 V8.GC_MC_CLEAR_STRING_TABLE: n=32, median/p90=0.085/0.124 ms.
- PID 270504 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=4, median/p90=0.112/0.598 ms.
- PID 270504 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=4, median/p90=0.094/0.135 ms.
- PID 270504 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=4, median/p90=0.046/0.053 ms.
- PID 270504 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=4, median/p90=0.003/0.003 ms.
- PID 270504 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=4, median/p90=0.457/0.474 ms.
- PID 270504 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=4, median/p90=0.16/0.177 ms.
- PID 270504 V8.GC_MC_CLEAR_WEAK_LISTS: n=4, median/p90=0.004/0.004 ms.
- PID 270504 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=4, median/p90=0.038/0.061 ms.
- PID 270504 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=4, median/p90=0.243/0.283 ms.
- PID 270504 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=4, median/p90=0.002/0.003 ms.
- PID 270504 V8.GC_MC_COMPLETE_SWEEPING: n=4, median/p90=0.007/0.014 ms.
- PID 270504 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=4, median/p90=0.007/0.008 ms.
- PID 270504 V8.GC_MC_EPILOGUE: n=4, median/p90=0.003/0.003 ms.
- PID 270504 V8.GC_MC_EVACUATE: n=8, median/p90=0.006/3.17 ms.
- PID 270504 V8.GC_MC_EVACUATE_COPY: n=4, median/p90=0.971/1.294 ms.
- PID 270504 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=4, median/p90=0.672/1.133 ms.
- PID 270504 V8.GC_MC_EVACUATE_EPILOGUE: n=4, median/p90=0.006/0.052 ms.
- PID 270504 V8.GC_MC_EVACUATE_PROLOGUE: n=4, median/p90=0.039/0.049 ms.
- PID 270504 V8.GC_MC_EVACUATE_REBALANCE: n=4, median/p90=0.003/0.003 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=4, median/p90=1.738/1.771 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=4, median/p90=0.004/0.011 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=4, median/p90=0.165/0.271 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=4, median/p90=0.277/0.291 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=4, median/p90=0.244/0.335 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=4, median/p90=1.116/1.219 ms.
- PID 270504 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=4, median/p90=0.021/0.028 ms.
- PID 270504 V8.GC_MC_FINISH: n=4, median/p90=0.489/0.54 ms.
- PID 270504 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=4, median/p90=0.009/0.009 ms.
- PID 270504 V8.GC_MC_INCREMENTAL: n=260, median/p90=0.032/0.189 ms.
- PID 270504 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=260, median/p90=0.003/0.073 ms.
- PID 270504 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=4, median/p90=0.008/0.02 ms.
- PID 270504 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=4, median/p90=0.008/0.013 ms.
- PID 270504 V8.GC_MC_INCREMENTAL_START: n=4, median/p90=0.419/2.877 ms.
- PID 270504 V8.GC_MC_MARK: n=4, median/p90=0.968/1.987 ms.
- PID 270504 V8.GC_MC_MARK_CLIENT_HEAPS: n=4, median/p90=0.003/0.003 ms.
- PID 270504 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=8, median/p90=0.008/1.534 ms.
- PID 270504 V8.GC_MC_MARK_EMBEDDER_TRACING: n=84, median/p90=0.002/0.002 ms.
- PID 270504 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=4, median/p90=0.004/0.01 ms.
- PID 270504 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=4, median/p90=0.309/1.331 ms.
- PID 270504 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=4, median/p90=0.159/0.192 ms.
- PID 270504 V8.GC_MC_MARK_RETAIN_MAPS: n=4, median/p90=0.007/0.009 ms.
- PID 270504 V8.GC_MC_MARK_ROOTS: n=12, median/p90=0.062/0.19 ms.
- PID 270504 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=4, median/p90=0.019/0.038 ms.
- PID 270504 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=80, median/p90=0.007/0.013 ms.
- PID 270504 V8.GC_MC_PROLOGUE: n=4, median/p90=0.011/0.011 ms.
- PID 270504 V8.GC_MC_SWEEP: n=19, median/p90=0.006/0.052 ms.
- PID 270504 V8.GC_MC_SWEEP_NEW_LO: n=4, median/p90=0.014/0.017 ms.
- PID 270504 V8.GC_MC_SWEEP_START_JOBS: n=4, median/p90=0.01/0.012 ms.
- PID 270504 V8.GC_SCAVENGER: n=75, median/p90=0.814/1.367 ms.
- PID 270504 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=238, median/p90=0.125/0.431 ms.
- PID 270504 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=51, median/p90=0.037/0.062 ms.
- PID 270504 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=58, median/p90=0.037/0.056 ms.
- PID 270504 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=75, median/p90=0.025/0.04 ms.
- PID 270504 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=75, median/p90=0.003/0.004 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE: n=75, median/p90=0.785/1.348 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=75, median/p90=0.025/0.039 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=75, median/p90=0.019/0.03 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=103, median/p90=0.061/0.418 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=75, median/p90=0.368/1.087 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=75, median/p90=0.012/0.018 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=75, median/p90=0.075/0.227 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=75, median/p90=0.083/0.112 ms.
- PID 270504 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=75, median/p90=0.074/0.108 ms.
- PID 270504 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=48, median/p90=0.051/0.08 ms.
- PID 270504 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=48, median/p90=0.045/0.066 ms.
- PID 270504 V8.GC_TIME_TO_SAFEPOINT: n=83, median/p90=0.002/0.003 ms.

### firefox / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-53-11-116Z-270597.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=6847; GC/CC frame categories=none observed; marker candidates=GCMinor (n=19), ForgetSkippable (n=18), Parallel marking ran (n=17), Parallel marking donated work (n=16), GCSlice (n=12), Parallel marking wait (n=10), LazyPurgePeek (n=6), CC (n=4), CCSlice (n=2), GCMajor (n=2), LazyPurge (n=2).
  - GC/CC marker interval GCMinor [GC / CC]: matched=19, duration median/p90=1.0388210000000981/3.1055350000001454 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=18, duration median/p90=0.1305290000018431/1.9027380000006815 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=17, duration median/p90=0.027835000000777654/8.72597499999938 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=12, duration median/p90=1.2797499999996944/12.359762000000046 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=10, duration median/p90=0.008981999999377877/0.04516700000021956 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=3.744155000000319/10.56354100000135 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=3.773627000000488/10.626803999999538 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=52.16230600000017/86.14777900000081 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=2, duration median/p90=0.16140900000027614/1.504055999999764 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=8315; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=7233; GC/CC frame categories=none observed; marker candidates=GC Interrupt (n=1).
  - GC/CC marker interval GC Interrupt [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=24; GC/CC frame categories=none observed; marker candidates=CC (n=10), GCMajor (n=5), GCMinor (n=5), GCSlice (n=5).
  - GC/CC marker interval CC [GC / CC]: matched=5, duration median/p90=0.18858100000034028/0.7423370000033174 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=5, duration median/p90=1.214402000005066/1.9224079999985406 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=5, duration median/p90=0.0017359999983455054/0.4342179999994187 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=5, duration median/p90=1.214402000005066/1.9224079999985406 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=23; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.06775699999980134/0.22440699999970093 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=0.784894999998869/1.7193020000004253 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.0018760000002657762/0.23104400000011083 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=0.784894999998869/1.7193020000004253 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=525; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=12), GCMinor (n=11), GCSlice (n=8), LazyPurgePeek (n=6), CC (n=4), LazyPurge (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=12, duration median/p90=0.034123000001272885/0.15488200000072538 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=11, duration median/p90=0.8743359999998574/1.8373929999997927 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=8, duration median/p90=0.08659799999986717/11.58681599999909 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=4, duration median/p90=0.13992099999995844/2.52549800000088 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.7139790000001085/3.331050000000687 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=0.7282820000000356/3.3691369999996823 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=41.174237000001085/66.4521020000011 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=31647; GC/CC frame categories=none observed; marker candidates=GCMinor (n=192), Parallel marking ran (n=100), Parallel marking wait (n=65), GCSlice (n=57), Parallel marking donated work (n=54), ForgetSkippable (n=50), LazyPurgePeek (n=19), CC (n=12), CCSlice (n=10), LazyPurge (n=8), GCMajor (n=6).
  - GC/CC marker interval GCMinor [GC / CC]: matched=192, duration median/p90=0.8718239999980142/1.7301129999996192 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=100, duration median/p90=0.09882799999832059/3.927341000002343 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=65, duration median/p90=0.01122400000167545/0.5476629999975557 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=57, duration median/p90=1.3475629999993544/8.325863999998546 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=50, duration median/p90=0.3425680000000284/0.7078620000029332 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=10, duration median/p90=5.74583800000255/8.747705000001588 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=8, duration median/p90=0.0018050000007860945/0.19832700000188197 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=6, duration median/p90=10.189511000000493/39.45366499999909 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=6, duration median/p90=661.1804590000029/919.0165689999994 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=23; GC/CC frame categories=none observed; marker candidates=none observed.

### firefox / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-53-53-388Z-270899.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=6757; GC/CC frame categories=none observed; marker candidates=Parallel marking ran (n=26), Parallel marking donated work (n=25), GCMinor (n=17), ForgetSkippable (n=16), LazyPurgePeek (n=16), Parallel marking wait (n=16), GCSlice (n=14), LazyPurge (n=8), CC (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=26, duration median/p90=0.021053000000392785/2.417953000000125 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=17, duration median/p90=0.8507900000004156/2.5058399999998073 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=16, duration median/p90=0.33252100000026985/2.007353000000876 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=16, duration median/p90=0.011118000000351458/0.03271099999983562 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=14, duration median/p90=1.3798530000003666/12.379102999999304 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=8, duration median/p90=0.4367500000007567/1.0769689999997354 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=2.2415150000015274/12.977522000001045 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=2.2649380000002566/13.031754999999976 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=26.155462000000625/93.59012200000143 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=8416; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=7198; GC/CC frame categories=none observed; marker candidates=GC Interrupt (n=2).
  - GC/CC marker interval GC Interrupt [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / CanvasRenderer: eventDelay samples=5; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=26; GC/CC frame categories=none observed; marker candidates=CC (n=10), GCMajor (n=5), GCMinor (n=5), GCSlice (n=5).
  - GC/CC marker interval CC [GC / CC]: matched=5, duration median/p90=0.17074800000045798/0.25694600000133505 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=5, duration median/p90=0.6764829999956419/2.16056799999933 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=5, duration median/p90=0.001314999999522115/0.2203849999996237 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=5, duration median/p90=0.6764829999956419/2.16056799999933 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=19; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.08005400000001828/0.14948400000048423 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=1.9113549999992756/2.1081229999999778 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.0015550000007351628/0.3297609999999622 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=1.9113549999992756/2.1081229999999778 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=498; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=12), GCMinor (n=11), GCSlice (n=8), LazyPurgePeek (n=5), CC (n=4), LazyPurge (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=12, duration median/p90=0.0318409999999858/0.17669300000125077 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=11, duration median/p90=1.014993000000004/2.6268479999998817 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=8, duration median/p90=0.08277199999974982/11.097499000001335 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=4, duration median/p90=0.11917299999913666/0.9222520000002987 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.7925589999995282/3.7108210000005784 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=0.808113000000958/3.748439999999391 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=40.90930599999956/48.11483599999883 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=31507; GC/CC frame categories=none observed; marker candidates=GCMinor (n=216), Parallel marking ran (n=107), Parallel marking wait (n=77), ForgetSkippable (n=51), GCSlice (n=51), Parallel marking donated work (n=49), LazyPurgePeek (n=21), CC (n=12), CCSlice (n=10), LazyPurge (n=7), GCMajor (n=6).
  - GC/CC marker interval GCMinor [GC / CC]: matched=216, duration median/p90=0.8776099999995495/1.3317390000001978 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=107, duration median/p90=0.1095260000001872/3.9192459999976563 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=77, duration median/p90=0.010760000001027947/0.04918600000019069 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=51, duration median/p90=0.3156639999979234/0.7345020000011573 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=51, duration median/p90=2.1325049999977637/9.494853000000148 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=10, duration median/p90=5.715269999996963/7.652846999997564 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=7, duration median/p90=0.0019339999998919666/0.05366500000036467 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=6, duration median/p90=11.453663000000233/38.362731999999596 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=6, duration median/p90=578.2256469999993/1048.7134600000009 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=22; GC/CC frame categories=none observed; marker candidates=none observed.

### chromium / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-54-35-519Z.json)

Heap and DOM counters are kept process-scoped:
- PID 271315: n=6788, JS heap median/p90=70236044/106917200 bytes, first-to-last delta=37326056 bytes, peak=138234608 bytes.
- MajorGC PID 271315: n=3, duration median/p90=5.547/7.644 ms; heap before/after median=92473888/25663948 bytes.
- MinorGC PID 271315: n=77, duration median/p90=0.95/2.276 ms; heap before/after median=75226244/33065904 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 271315 V8.GCHandleGCRequest: n=1, median/p90=7.681/7.681 ms.
- PID 271315 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GCMarkTransitiveClosureFixpoint: n=60, median/p90=0.012/0.019 ms.
- PID 271315 V8.GCReachTransitiveClosureWithEmbedder: n=63, median/p90=0.005/0.005 ms.
- PID 271315 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=3, median/p90=0.007/0.007 ms.
- PID 271315 V8.GC_BACKGROUND_UNPARK: n=5, median/p90=0.461/4.408 ms.
- PID 271315 V8.GC_CONSERVATIVE_STACK_SCANNING: n=3, median/p90=0.003/0.003 ms.
- PID 271315 V8.GC_HEAP_DUMP_STATISTICS: n=80, median/p90=0.002/0.003 ms.
- PID 271315 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=3, median/p90=0.1/0.131 ms.
- PID 271315 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=6, median/p90=0.008/0.174 ms.
- PID 271315 V8.GC_HEAP_EPILOGUE: n=80, median/p90=0.004/0.006 ms.
- PID 271315 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=80, median/p90=0.004/0.006 ms.
- PID 271315 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=80, median/p90=0.008/0.015 ms.
- PID 271315 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=80, median/p90=0.005/0.015 ms.
- PID 271315 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=3, median/p90=0.003/0.005 ms.
- PID 271315 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=3, median/p90=0.01/0.012 ms.
- PID 271315 V8.GC_HEAP_PROLOGUE: n=80, median/p90=0.002/0.004 ms.
- PID 271315 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=80, median/p90=0.002/0.003 ms.
- PID 271315 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 271315 V8.GC_MARK_COMPACTOR: n=3, median/p90=5.354/7.449 ms.
- PID 271315 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=7, median/p90=0.639/0.943 ms.
- PID 271315 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=8, median/p90=0.114/0.19 ms.
- PID 271315 V8.GC_MC_BACKGROUND_MARKING: n=73, median/p90=0.034/7.746 ms.
- PID 271315 V8.GC_MC_BACKGROUND_SWEEPING: n=21, median/p90=0.019/4.628 ms.
- PID 271315 V8.GC_MC_CLEAR: n=3, median/p90=1.085/1.45 ms.
- PID 271315 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=3, median/p90=0.073/0.167 ms.
- PID 271315 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=3, median/p90=0.003/0.003 ms.
- PID 271315 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=3, median/p90=0.002/0.002 ms.
- PID 271315 V8.GC_MC_CLEAR_JOIN_JOB: n=3, median/p90=0.873/1.169 ms.
- PID 271315 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=3, median/p90=0.002/0.003 ms.
- PID 271315 V8.GC_MC_CLEAR_MAPS: n=3, median/p90=0.096/0.847 ms.
- PID 271315 V8.GC_MC_CLEAR_STRING_TABLE: n=24, median/p90=0.092/0.124 ms.
- PID 271315 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=3, median/p90=0.148/0.175 ms.
- PID 271315 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=3, median/p90=0.097/0.165 ms.
- PID 271315 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=3, median/p90=0.063/0.119 ms.
- PID 271315 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=3, median/p90=0.004/0.005 ms.
- PID 271315 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=3, median/p90=0.487/0.517 ms.
- PID 271315 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=3, median/p90=0.177/0.272 ms.
- PID 271315 V8.GC_MC_CLEAR_WEAK_LISTS: n=3, median/p90=0.004/0.004 ms.
- PID 271315 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=3, median/p90=0.044/0.045 ms.
- PID 271315 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=3, median/p90=0.225/0.244 ms.
- PID 271315 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=3, median/p90=0.003/0.003 ms.
- PID 271315 V8.GC_MC_COMPLETE_SWEEPING: n=3, median/p90=0.007/0.009 ms.
- PID 271315 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=3, median/p90=0.007/0.007 ms.
- PID 271315 V8.GC_MC_EPILOGUE: n=3, median/p90=0.003/0.004 ms.
- PID 271315 V8.GC_MC_EVACUATE: n=6, median/p90=0.013/3.107 ms.
- PID 271315 V8.GC_MC_EVACUATE_COPY: n=3, median/p90=0.744/1.222 ms.
- PID 271315 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=3, median/p90=0.678/1.144 ms.
- PID 271315 V8.GC_MC_EVACUATE_EPILOGUE: n=3, median/p90=0.008/0.123 ms.
- PID 271315 V8.GC_MC_EVACUATE_PROLOGUE: n=3, median/p90=0.043/0.051 ms.
- PID 271315 V8.GC_MC_EVACUATE_REBALANCE: n=3, median/p90=0.003/0.003 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=3, median/p90=1.581/1.701 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=3, median/p90=0.004/0.004 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=3, median/p90=0.109/0.217 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=3, median/p90=0.266/0.278 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=3, median/p90=0.201/0.286 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=3, median/p90=1.052/1.11 ms.
- PID 271315 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=3, median/p90=0.018/0.023 ms.
- PID 271315 V8.GC_MC_FINISH: n=3, median/p90=0.346/1.054 ms.
- PID 271315 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=3, median/p90=0.009/0.01 ms.
- PID 271315 V8.GC_MC_INCREMENTAL: n=336, median/p90=0.032/0.189 ms.
- PID 271315 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=336, median/p90=0.003/0.067 ms.
- PID 271315 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=3, median/p90=0.009/0.012 ms.
- PID 271315 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=3, median/p90=0.007/0.007 ms.
- PID 271315 V8.GC_MC_INCREMENTAL_START: n=3, median/p90=0.43/0.667 ms.
- PID 271315 V8.GC_MC_MARK: n=3, median/p90=1.012/1.987 ms.
- PID 271315 V8.GC_MC_MARK_CLIENT_HEAPS: n=3, median/p90=0.004/0.012 ms.
- PID 271315 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=6, median/p90=0.005/0.049 ms.
- PID 271315 V8.GC_MC_MARK_EMBEDDER_TRACING: n=63, median/p90=0.002/0.002 ms.
- PID 271315 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=3, median/p90=0.004/0.007 ms.
- PID 271315 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=3, median/p90=0.621/1.297 ms.
- PID 271315 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=3, median/p90=0.164/0.211 ms.
- PID 271315 V8.GC_MC_MARK_RETAIN_MAPS: n=3, median/p90=0.01/0.011 ms.
- PID 271315 V8.GC_MC_MARK_ROOTS: n=9, median/p90=0.045/0.206 ms.
- PID 271315 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=3, median/p90=0.031/0.032 ms.
- PID 271315 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=60, median/p90=0.007/0.009 ms.
- PID 271315 V8.GC_MC_PROLOGUE: n=3, median/p90=0.012/0.012 ms.
- PID 271315 V8.GC_MC_SWEEP: n=14, median/p90=0.006/0.049 ms.
- PID 271315 V8.GC_MC_SWEEP_NEW_LO: n=3, median/p90=0.002/0.025 ms.
- PID 271315 V8.GC_MC_SWEEP_START_JOBS: n=3, median/p90=0.009/0.011 ms.
- PID 271315 V8.GC_SCAVENGER: n=77, median/p90=0.81/2.125 ms.
- PID 271315 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=215, median/p90=0.156/0.572 ms.
- PID 271315 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=53, median/p90=0.033/0.056 ms.
- PID 271315 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=64, median/p90=0.036/0.05 ms.
- PID 271315 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=77, median/p90=0.03/0.05 ms.
- PID 271315 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=77, median/p90=0.003/0.004 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE: n=77, median/p90=0.784/2.082 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=77, median/p90=0.024/0.046 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=77, median/p90=0.02/0.036 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=99, median/p90=0.101/0.622 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=77, median/p90=0.339/1.682 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=77, median/p90=0.013/0.019 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=77, median/p90=0.072/0.21 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=77, median/p90=0.084/0.136 ms.
- PID 271315 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=77, median/p90=0.073/0.103 ms.
- PID 271315 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=54, median/p90=0.051/0.093 ms.
- PID 271315 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=52, median/p90=0.048/0.065 ms.
- PID 271315 V8.GC_TIME_TO_SAFEPOINT: n=83, median/p90=0.002/0.003 ms.

### chromium / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-55-22-145Z.json)

Heap and DOM counters are kept process-scoped:
- PID 271531: n=6844, JS heap median/p90=69952448/108328960 bytes, first-to-last delta=31635672 bytes, peak=141404152 bytes.
- MajorGC PID 271531: n=4, duration median/p90=6.253/7.099 ms; heap before/after median=56028832/25756840 bytes.
- MinorGC PID 271531: n=76, duration median/p90=1.015/1.812 ms; heap before/after median=73264844/32616224 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 271531 V8.GCHandleGCRequest: n=3, median/p90=6.916/7.141 ms.
- PID 271531 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GCMarkTransitiveClosureFixpoint: n=80, median/p90=0.012/0.021 ms.
- PID 271531 V8.GCReachTransitiveClosureWithEmbedder: n=84, median/p90=0.005/0.012 ms.
- PID 271531 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=4, median/p90=0.012/2.665 ms.
- PID 271531 V8.GC_BACKGROUND_SAFEPOINT: n=3, median/p90=0.475/1.934 ms.
- PID 271531 V8.GC_BACKGROUND_UNPARK: n=4, median/p90=0.639/5.029 ms.
- PID 271531 V8.GC_CONSERVATIVE_STACK_SCANNING: n=4, median/p90=0.002/0.002 ms.
- PID 271531 V8.GC_HEAP_DUMP_STATISTICS: n=80, median/p90=0.002/0.003 ms.
- PID 271531 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=4, median/p90=0.071/0.126 ms.
- PID 271531 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=8, median/p90=0.006/0.255 ms.
- PID 271531 V8.GC_HEAP_EPILOGUE: n=80, median/p90=0.004/0.005 ms.
- PID 271531 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=80, median/p90=0.004/0.005 ms.
- PID 271531 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=80, median/p90=0.008/0.01 ms.
- PID 271531 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=80, median/p90=0.005/0.01 ms.
- PID 271531 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=4, median/p90=0.004/0.005 ms.
- PID 271531 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=4, median/p90=0.006/0.01 ms.
- PID 271531 V8.GC_HEAP_PROLOGUE: n=80, median/p90=0.002/0.004 ms.
- PID 271531 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=80, median/p90=0.002/0.003 ms.
- PID 271531 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 271531 V8.GC_MARK_COMPACTOR: n=4, median/p90=6.079/6.927 ms.
- PID 271531 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=10, median/p90=0.777/1.155 ms.
- PID 271531 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=10, median/p90=0.097/0.251 ms.
- PID 271531 V8.GC_MC_BACKGROUND_MARKING: n=91, median/p90=0.028/10.143 ms.
- PID 271531 V8.GC_MC_BACKGROUND_SWEEPING: n=33, median/p90=0.013/4.307 ms.
- PID 271531 V8.GC_MC_CLEAR: n=4, median/p90=1.009/1.051 ms.
- PID 271531 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=4, median/p90=0.067/0.116 ms.
- PID 271531 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=4, median/p90=0.002/0.004 ms.
- PID 271531 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=4, median/p90=0.002/0.023 ms.
- PID 271531 V8.GC_MC_CLEAR_JOIN_JOB: n=4, median/p90=0.796/0.871 ms.
- PID 271531 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=4, median/p90=0.003/0.004 ms.
- PID 271531 V8.GC_MC_CLEAR_MAPS: n=4, median/p90=0.065/0.084 ms.
- PID 271531 V8.GC_MC_CLEAR_STRING_TABLE: n=32, median/p90=0.084/0.12 ms.
- PID 271531 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=4, median/p90=0.096/0.161 ms.
- PID 271531 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=4, median/p90=0.093/0.105 ms.
- PID 271531 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=4, median/p90=0.04/0.05 ms.
- PID 271531 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=4, median/p90=0.003/0.003 ms.
- PID 271531 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=4, median/p90=0.469/0.528 ms.
- PID 271531 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=4, median/p90=0.165/0.187 ms.
- PID 271531 V8.GC_MC_CLEAR_WEAK_LISTS: n=4, median/p90=0.003/0.005 ms.
- PID 271531 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=4, median/p90=0.035/0.045 ms.
- PID 271531 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=4, median/p90=0.256/0.431 ms.
- PID 271531 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=4, median/p90=0.002/0.003 ms.
- PID 271531 V8.GC_MC_COMPLETE_SWEEPING: n=4, median/p90=0.007/0.008 ms.
- PID 271531 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=4, median/p90=0.007/0.008 ms.
- PID 271531 V8.GC_MC_EPILOGUE: n=4, median/p90=0.003/0.004 ms.
- PID 271531 V8.GC_MC_EVACUATE: n=8, median/p90=0.006/3.509 ms.
- PID 271531 V8.GC_MC_EVACUATE_COPY: n=4, median/p90=1.033/1.609 ms.
- PID 271531 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=4, median/p90=0.833/1.267 ms.
- PID 271531 V8.GC_MC_EVACUATE_EPILOGUE: n=4, median/p90=0.007/0.073 ms.
- PID 271531 V8.GC_MC_EVACUATE_PROLOGUE: n=4, median/p90=0.042/0.045 ms.
- PID 271531 V8.GC_MC_EVACUATE_REBALANCE: n=4, median/p90=0.003/0.003 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=4, median/p90=1.686/1.841 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=4, median/p90=0.004/0.005 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=4, median/p90=0.169/0.278 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=4, median/p90=0.272/0.283 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=4, median/p90=0.244/0.395 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=4, median/p90=1.109/1.173 ms.
- PID 271531 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=4, median/p90=0.02/0.023 ms.
- PID 271531 V8.GC_MC_FINISH: n=4, median/p90=0.501/0.631 ms.
- PID 271531 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=4, median/p90=0.009/0.016 ms.
- PID 271531 V8.GC_MC_INCREMENTAL: n=425, median/p90=0.04/0.214 ms.
- PID 271531 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=425, median/p90=0.004/0.08 ms.
- PID 271531 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=4, median/p90=0.008/0.013 ms.
- PID 271531 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=4, median/p90=0.007/0.011 ms.
- PID 271531 V8.GC_MC_INCREMENTAL_START: n=4, median/p90=0.301/0.801 ms.
- PID 271531 V8.GC_MC_MARK: n=4, median/p90=0.858/2.292 ms.
- PID 271531 V8.GC_MC_MARK_CLIENT_HEAPS: n=4, median/p90=0.003/0.003 ms.
- PID 271531 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=8, median/p90=0.007/0.066 ms.
- PID 271531 V8.GC_MC_MARK_EMBEDDER_TRACING: n=84, median/p90=0.002/0.002 ms.
- PID 271531 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=4, median/p90=0.004/0.005 ms.
- PID 271531 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=4, median/p90=0.22/1.598 ms.
- PID 271531 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=4, median/p90=0.153/0.197 ms.
- PID 271531 V8.GC_MC_MARK_RETAIN_MAPS: n=4, median/p90=0.008/0.011 ms.
- PID 271531 V8.GC_MC_MARK_ROOTS: n=12, median/p90=0.055/0.183 ms.
- PID 271531 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=4, median/p90=0.025/0.03 ms.
- PID 271531 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=80, median/p90=0.007/0.015 ms.
- PID 271531 V8.GC_MC_PROLOGUE: n=4, median/p90=0.011/0.012 ms.
- PID 271531 V8.GC_MC_SWEEP: n=20, median/p90=0.006/0.038 ms.
- PID 271531 V8.GC_MC_SWEEP_NEW_LO: n=4, median/p90=0.003/0.025 ms.
- PID 271531 V8.GC_MC_SWEEP_START_JOBS: n=4, median/p90=0.011/0.015 ms.
- PID 271531 V8.GC_SCAVENGER: n=76, median/p90=0.82/1.596 ms.
- PID 271531 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=185, median/p90=0.169/0.675 ms.
- PID 271531 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=42, median/p90=0.033/0.064 ms.
- PID 271531 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=64, median/p90=0.033/0.049 ms.
- PID 271531 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=76, median/p90=0.029/0.043 ms.
- PID 271531 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=76, median/p90=0.002/0.003 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE: n=76, median/p90=0.783/1.554 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=76, median/p90=0.026/0.045 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=76, median/p90=0.017/0.031 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=95, median/p90=0.15/0.489 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=76, median/p90=0.359/1.444 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=76, median/p90=0.014/0.019 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=76, median/p90=0.07/0.199 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=76, median/p90=0.085/0.139 ms.
- PID 271531 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=76, median/p90=0.071/0.105 ms.
- PID 271531 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=51, median/p90=0.057/0.098 ms.
- PID 271531 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=50, median/p90=0.045/0.064 ms.
- PID 271531 V8.GC_TIME_TO_SAFEPOINT: n=84, median/p90=0.002/0.003 ms.

### firefox / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-56-08-392Z-271619.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=6805; GC/CC frame categories=none observed; marker candidates=Parallel marking donated work (n=27), ForgetSkippable (n=20), GCMinor (n=18), Parallel marking ran (n=16), LazyPurgePeek (n=12), Parallel marking wait (n=12), GCSlice (n=11), LazyPurge (n=7), CC (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=20, duration median/p90=0.14809699999750592/0.8156390000003739 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=18, duration median/p90=0.757378000000017/3.7313130000002275 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=16, duration median/p90=0.020150999998804764/9.245059999999285 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=12, duration median/p90=0.008291000000099302/0.028940000000147847 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=11, duration median/p90=0.35299900000063644/12.369384999999966 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=7, duration median/p90=0.2542990000001737/0.5841450000007171 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=2.632314000000406/10.684774000001198 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=2.685555000000022/10.717681999998604 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=36.092821000000185/88.75355500000114 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=7975; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=7511; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=25; GC/CC frame categories=none observed; marker candidates=CC (n=10), GCMajor (n=5), GCMinor (n=5), GCSlice (n=5).
  - GC/CC marker interval CC [GC / CC]: matched=5, duration median/p90=0.08761300000332994/0.24661100000230363 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=5, duration median/p90=1.346787000002223/2.6666840000034426 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=5, duration median/p90=0.0016880000002856832/0.2162930000004053 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=5, duration median/p90=1.346787000002223/2.6666840000034426 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=20; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.07456200000160607/0.13674799999989773 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=1.6796070000000327/2.0349500000011176 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.001405999999406049/0.274253000000499 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=1.6796070000000327/2.0349500000011176 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=509; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=12), GCMinor (n=11), GCSlice (n=8), LazyPurgePeek (n=6), CC (n=4), LazyPurge (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=12, duration median/p90=0.032255000000077416/0.15589400000135356 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=11, duration median/p90=1.1178060000002006/1.726122999999916 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=8, duration median/p90=0.06039699999928416/16.104397000000972 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=4, duration median/p90=0.12476100000003498/0.9587819999997009 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.8723649999992631/3.2788849999997183 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=0.8921190000000934/3.3119819999992615 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=59.360059999999066/71.47609000000011 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=31424; GC/CC frame categories=none observed; marker candidates=GCMinor (n=219), Parallel marking ran (n=107), Parallel marking wait (n=77), GCSlice (n=53), ForgetSkippable (n=51), Parallel marking donated work (n=48), LazyPurgePeek (n=23), CC (n=12), CCSlice (n=8), LazyPurge (n=8), GCMajor (n=6).
  - GC/CC marker interval GCMinor [GC / CC]: matched=219, duration median/p90=0.8722779999989143/1.3188279999994847 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=107, duration median/p90=0.1398319999971136/4.360405000003084 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=77, duration median/p90=0.011296000000584172/0.5007469999982277 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=53, duration median/p90=2.1352460000016436/7.437253000000055 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=51, duration median/p90=0.3623799999986659/0.7074659999998403 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=8, duration median/p90=7.083935999999085/12.777173000002222 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=8, duration median/p90=0.040075000000797445/0.2066579999991518 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=6, duration median/p90=9.198327000000063/12.704244000000472 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=6, duration median/p90=639.9246219999986/958.6029509999971 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=22; GC/CC frame categories=none observed; marker candidates=none observed.

### firefox / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-56-50-814Z-271903.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=6746; GC/CC frame categories=none observed; marker candidates=Parallel marking donated work (n=37), Parallel marking ran (n=27), Parallel marking wait (n=22), GCMinor (n=18), ForgetSkippable (n=17), LazyPurgePeek (n=14), GCSlice (n=11), LazyPurge (n=5), CC (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=27, duration median/p90=0.020468000000619213/1.0102139999999054 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=22, duration median/p90=0.008551000000807107/0.0528969999995752 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=18, duration median/p90=0.8435540000000401/3.267210999999861 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=17, duration median/p90=0.34546600000066974/2.3511280000002444 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=11, duration median/p90=1.426564999999755/12.299786000001404 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=5, duration median/p90=0.26721400000133144/2.4610589999992953 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=2.659392999999909/9.534928999999465 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=2.678979000000254/9.570088000000396 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=52.94734199999948/81.63712099999975 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=8144; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=7229; GC/CC frame categories=none observed; marker candidates=GC Interrupt (n=2).
  - GC/CC marker interval GC Interrupt [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=24; GC/CC frame categories=none observed; marker candidates=CC (n=10), GCMajor (n=5), GCMinor (n=5), GCSlice (n=5).
  - GC/CC marker interval CC [GC / CC]: matched=5, duration median/p90=0.06513599999925646/0.2871519999971497 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=5, duration median/p90=1.9345479999974486/2.675162000000455 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=5, duration median/p90=0.0020120000044698827/0.34329600000000937 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=5, duration median/p90=1.9345479999974486/2.675162000000455 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=24; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.08075000000008004/0.1755349999993996 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=3.6531119999999646/7.568009999999958 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.00181700000030105/3.2017130000003817 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=3.6531119999999646/7.568009999999958 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=522; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=12), GCMinor (n=10), GCSlice (n=8), LazyPurgePeek (n=7), LazyPurge (n=6), CC (n=4), CCSlice (n=2), GCMajor (n=2).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=12, duration median/p90=0.03642000000036205/0.15593400000034308 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=10, duration median/p90=0.7995860000000903/3.2090939999998227 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=8, duration median/p90=0.06686099999933504/11.294938999999431 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=6, duration median/p90=0.10085199999957695/1.0689370000000054 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.8188050000007934/3.8453759999993053 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=0.8377639999998792/3.8732840000011493 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=40.264939999999115/52.44364499999938 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=31257; GC/CC frame categories=none observed; marker candidates=GCMinor (n=195), Parallel marking ran (n=109), Parallel marking wait (n=77), GCSlice (n=61), ForgetSkippable (n=45), Parallel marking donated work (n=44), LazyPurgePeek (n=23), CC (n=12), CCSlice (n=11), GCMajor (n=6), LazyPurge (n=6).
  - GC/CC marker interval GCMinor [GC / CC]: matched=195, duration median/p90=0.8199619999977585/1.7757689999998547 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=109, duration median/p90=0.11423500000091735/4.145147999999608 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=77, duration median/p90=0.01195499999448657/0.5161690000004455 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=61, duration median/p90=1.776071000000229/7.817240000000311 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=45, duration median/p90=0.31215200000042387/0.8640449999984412 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=11, duration median/p90=5.623724000000948/9.560412000002543 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=6, duration median/p90=11.194999999999709/803.0472640000007 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=6, duration median/p90=610.7358200000017/1155.5396849999997 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=6, duration median/p90=0.002046000001428183/0.18426899999758461 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=24; GC/CC frame categories=none observed; marker candidates=none observed.

### chromium / keyboard-autorepeat (keyboard-autorepeat-2026-12-28T01-57-33-148Z.json)

Heap and DOM counters are kept process-scoped:
- PID 272321: n=6865, JS heap median/p90=68152896/102462288 bytes, first-to-last delta=33845160 bytes, peak=135920300 bytes.
- MajorGC PID 272321: n=4, duration median/p90=6.023/8.416 ms; heap before/after median=77783476/25624620 bytes.
- MinorGC PID 272321: n=78, duration median/p90=0.927/1.608 ms; heap before/after median=71604552/31950024 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 272321 V8.GCHandleGCRequest: n=2, median/p90=6.364/8.448 ms.
- PID 272321 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GCMarkTransitiveClosureFixpoint: n=80, median/p90=0.012/0.018 ms.
- PID 272321 V8.GCReachTransitiveClosureWithEmbedder: n=84, median/p90=0.004/0.005 ms.
- PID 272321 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=4, median/p90=0.009/0.021 ms.
- PID 272321 V8.GC_BACKGROUND_SAFEPOINT: n=1, median/p90=0.465/0.465 ms.
- PID 272321 V8.GC_BACKGROUND_UNPARK: n=5, median/p90=0.527/4.813 ms.
- PID 272321 V8.GC_CONSERVATIVE_STACK_SCANNING: n=4, median/p90=0.002/0.002 ms.
- PID 272321 V8.GC_HEAP_DUMP_STATISTICS: n=82, median/p90=0.002/0.003 ms.
- PID 272321 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=4, median/p90=0.074/0.118 ms.
- PID 272321 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=8, median/p90=0.006/0.218 ms.
- PID 272321 V8.GC_HEAP_EPILOGUE: n=82, median/p90=0.005/0.005 ms.
- PID 272321 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=82, median/p90=0.004/0.006 ms.
- PID 272321 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=82, median/p90=0.008/0.011 ms.
- PID 272321 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=82, median/p90=0.005/0.012 ms.
- PID 272321 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=4, median/p90=0.003/0.004 ms.
- PID 272321 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=4, median/p90=0.006/0.009 ms.
- PID 272321 V8.GC_HEAP_PROLOGUE: n=82, median/p90=0.002/0.004 ms.
- PID 272321 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=82, median/p90=0.002/0.003 ms.
- PID 272321 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 272321 V8.GC_MARK_COMPACTOR: n=4, median/p90=5.866/8.241 ms.
- PID 272321 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=9, median/p90=0.615/1.233 ms.
- PID 272321 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=10, median/p90=0.134/0.168 ms.
- PID 272321 V8.GC_MC_BACKGROUND_MARKING: n=63, median/p90=0.084/13.341 ms.
- PID 272321 V8.GC_MC_BACKGROUND_SWEEPING: n=22, median/p90=0.008/5.666 ms.
- PID 272321 V8.GC_MC_CLEAR: n=4, median/p90=1.072/1.249 ms.
- PID 272321 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=4, median/p90=0.072/0.108 ms.
- PID 272321 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=4, median/p90=0.003/0.003 ms.
- PID 272321 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=4, median/p90=0.001/0.002 ms.
- PID 272321 V8.GC_MC_CLEAR_JOIN_JOB: n=4, median/p90=0.863/1.063 ms.
- PID 272321 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=4, median/p90=0.002/0.002 ms.
- PID 272321 V8.GC_MC_CLEAR_MAPS: n=4, median/p90=0.062/0.074 ms.
- PID 272321 V8.GC_MC_CLEAR_STRING_TABLE: n=32, median/p90=0.085/0.115 ms.
- PID 272321 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=4, median/p90=0.093/0.153 ms.
- PID 272321 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=4, median/p90=0.091/0.108 ms.
- PID 272321 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=4, median/p90=0.042/0.044 ms.
- PID 272321 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=4, median/p90=0.002/0.003 ms.
- PID 272321 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=4, median/p90=0.462/0.492 ms.
- PID 272321 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=4, median/p90=0.166/0.171 ms.
- PID 272321 V8.GC_MC_CLEAR_WEAK_LISTS: n=4, median/p90=0.003/0.003 ms.
- PID 272321 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=4, median/p90=0.036/0.038 ms.
- PID 272321 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=4, median/p90=0.264/0.282 ms.
- PID 272321 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=4, median/p90=0.002/0.004 ms.
- PID 272321 V8.GC_MC_COMPLETE_SWEEPING: n=4, median/p90=0.007/0.014 ms.
- PID 272321 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=4, median/p90=0.006/0.041 ms.
- PID 272321 V8.GC_MC_EPILOGUE: n=4, median/p90=0.003/0.004 ms.
- PID 272321 V8.GC_MC_EVACUATE: n=8, median/p90=0.006/3.208 ms.
- PID 272321 V8.GC_MC_EVACUATE_COPY: n=4, median/p90=0.789/1.374 ms.
- PID 272321 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=4, median/p90=0.67/1.312 ms.
- PID 272321 V8.GC_MC_EVACUATE_EPILOGUE: n=4, median/p90=0.009/0.072 ms.
- PID 272321 V8.GC_MC_EVACUATE_PROLOGUE: n=4, median/p90=0.051/0.059 ms.
- PID 272321 V8.GC_MC_EVACUATE_REBALANCE: n=4, median/p90=0.003/0.003 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=4, median/p90=1.686/1.888 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=4, median/p90=0.004/0.004 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=4, median/p90=0.143/0.237 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=4, median/p90=0.284/0.377 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=4, median/p90=0.242/0.301 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=4, median/p90=1.079/1.331 ms.
- PID 272321 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=4, median/p90=0.018/0.02 ms.
- PID 272321 V8.GC_MC_FINISH: n=4, median/p90=0.478/3.089 ms.
- PID 272321 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=4, median/p90=0.009/0.01 ms.
- PID 272321 V8.GC_MC_INCREMENTAL: n=386, median/p90=0.036/0.179 ms.
- PID 272321 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=386, median/p90=0.003/0.053 ms.
- PID 272321 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=4, median/p90=0.007/0.009 ms.
- PID 272321 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=4, median/p90=0.007/0.009 ms.
- PID 272321 V8.GC_MC_INCREMENTAL_START: n=4, median/p90=0.397/0.436 ms.
- PID 272321 V8.GC_MC_MARK: n=4, median/p90=0.54/0.882 ms.
- PID 272321 V8.GC_MC_MARK_CLIENT_HEAPS: n=4, median/p90=0.002/0.003 ms.
- PID 272321 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=8, median/p90=0.005/0.031 ms.
- PID 272321 V8.GC_MC_MARK_EMBEDDER_TRACING: n=84, median/p90=0.002/0.002 ms.
- PID 272321 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=4, median/p90=0.004/0.004 ms.
- PID 272321 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=4, median/p90=0.196/0.244 ms.
- PID 272321 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=4, median/p90=0.155/0.177 ms.
- PID 272321 V8.GC_MC_MARK_RETAIN_MAPS: n=4, median/p90=0.008/0.014 ms.
- PID 272321 V8.GC_MC_MARK_ROOTS: n=12, median/p90=0.051/0.076 ms.
- PID 272321 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=4, median/p90=0.013/0.026 ms.
- PID 272321 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=80, median/p90=0.007/0.009 ms.
- PID 272321 V8.GC_MC_PROLOGUE: n=4, median/p90=0.011/0.012 ms.
- PID 272321 V8.GC_MC_SWEEP: n=18, median/p90=0.007/0.091 ms.
- PID 272321 V8.GC_MC_SWEEP_NEW_LO: n=4, median/p90=0.003/0.021 ms.
- PID 272321 V8.GC_MC_SWEEP_START_JOBS: n=4, median/p90=0.011/2.653 ms.
- PID 272321 V8.GC_SCAVENGER: n=78, median/p90=0.777/1.492 ms.
- PID 272321 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=217, median/p90=0.17/0.543 ms.
- PID 272321 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=59, median/p90=0.032/0.056 ms.
- PID 272321 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=63, median/p90=0.034/0.045 ms.
- PID 272321 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=78, median/p90=0.026/0.041 ms.
- PID 272321 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=78, median/p90=0.002/0.004 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE: n=78, median/p90=0.744/1.473 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=78, median/p90=0.023/0.049 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=78, median/p90=0.018/0.03 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=103, median/p90=0.087/0.318 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=78, median/p90=0.325/1.273 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=78, median/p90=0.013/0.02 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=78, median/p90=0.078/0.206 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=78, median/p90=0.081/0.119 ms.
- PID 272321 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=78, median/p90=0.072/0.085 ms.
- PID 272321 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=55, median/p90=0.047/0.073 ms.
- PID 272321 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=56, median/p90=0.042/0.058 ms.
- PID 272321 V8.GC_TIME_TO_SAFEPOINT: n=86, median/p90=0.002/0.003 ms.

### chromium / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-58-19-743Z.json)

Heap and DOM counters are kept process-scoped:
- PID 272546: n=2215, JS heap median/p90=51196928/68530220 bytes, first-to-last delta=61691980 bytes, peak=80088200 bytes.
- MajorGC PID 272546: n=1, duration median/p90=7.432/7.432 ms; heap before/after median=40788720/24972384 bytes.
- MinorGC PID 272546: n=39, duration median/p90=1.023/3.098 ms; heap before/after median=27929216/19824392 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 272546 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GCMarkTransitiveClosureFixpoint: n=20, median/p90=0.01/0.017 ms.
- PID 272546 V8.GCReachTransitiveClosureWithEmbedder: n=21, median/p90=0.004/0.005 ms.
- PID 272546 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=1, median/p90=2.386/2.386 ms.
- PID 272546 V8.GC_BACKGROUND_UNPARK: n=5, median/p90=1.68/7.886 ms.
- PID 272546 V8.GC_CONSERVATIVE_STACK_SCANNING: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_HEAP_DUMP_STATISTICS: n=40, median/p90=0.002/0.003 ms.
- PID 272546 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=1, median/p90=0.054/0.054 ms.
- PID 272546 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=2, median/p90=0.005/0.173 ms.
- PID 272546 V8.GC_HEAP_EPILOGUE: n=40, median/p90=0.004/0.005 ms.
- PID 272546 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=40, median/p90=0.004/0.005 ms.
- PID 272546 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=40, median/p90=0.008/0.008 ms.
- PID 272546 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=40, median/p90=0.005/0.009 ms.
- PID 272546 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.009/0.009 ms.
- PID 272546 V8.GC_HEAP_PROLOGUE: n=40, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=40, median/p90=0.002/0.003 ms.
- PID 272546 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 272546 V8.GC_MARK_COMPACTOR: n=1, median/p90=7.245/7.245 ms.
- PID 272546 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=2, median/p90=0.686/0.959 ms.
- PID 272546 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=2, median/p90=0.194/0.206 ms.
- PID 272546 V8.GC_MC_BACKGROUND_MARKING: n=28, median/p90=0.029/6.607 ms.
- PID 272546 V8.GC_MC_BACKGROUND_SWEEPING: n=9, median/p90=0.015/3.838 ms.
- PID 272546 V8.GC_MC_CLEAR: n=1, median/p90=1.29/1.29 ms.
- PID 272546 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=1, median/p90=0.055/0.055 ms.
- PID 272546 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=1, median/p90=0.002/0.002 ms.
- PID 272546 V8.GC_MC_CLEAR_JOIN_JOB: n=1, median/p90=1.032/1.032 ms.
- PID 272546 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_CLEAR_MAPS: n=1, median/p90=0.071/0.071 ms.
- PID 272546 V8.GC_MC_CLEAR_STRING_TABLE: n=8, median/p90=0.12/0.133 ms.
- PID 272546 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=1, median/p90=0.078/0.078 ms.
- PID 272546 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=1, median/p90=0.103/0.103 ms.
- PID 272546 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=1, median/p90=0.052/0.052 ms.
- PID 272546 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=1, median/p90=0.009/0.009 ms.
- PID 272546 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=1, median/p90=0.442/0.442 ms.
- PID 272546 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.162/0.162 ms.
- PID 272546 V8.GC_MC_CLEAR_WEAK_LISTS: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=1, median/p90=0.059/0.059 ms.
- PID 272546 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=1, median/p90=0.319/0.319 ms.
- PID 272546 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_COMPLETE_SWEEPING: n=1, median/p90=0.019/0.019 ms.
- PID 272546 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.006/0.006 ms.
- PID 272546 V8.GC_MC_EPILOGUE: n=1, median/p90=0.012/0.012 ms.
- PID 272546 V8.GC_MC_EVACUATE: n=2, median/p90=0.006/2.732 ms.
- PID 272546 V8.GC_MC_EVACUATE_COPY: n=1, median/p90=1.044/1.044 ms.
- PID 272546 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=1, median/p90=0.883/0.883 ms.
- PID 272546 V8.GC_MC_EVACUATE_EPILOGUE: n=1, median/p90=0.005/0.005 ms.
- PID 272546 V8.GC_MC_EVACUATE_PROLOGUE: n=1, median/p90=0.03/0.03 ms.
- PID 272546 V8.GC_MC_EVACUATE_REBALANCE: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=1, median/p90=1.646/1.646 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=1, median/p90=0.192/0.192 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=1, median/p90=0.263/0.263 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=1, median/p90=0.301/0.301 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=1, median/p90=1.04/1.04 ms.
- PID 272546 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=1, median/p90=0.018/0.018 ms.
- PID 272546 V8.GC_MC_FINISH: n=1, median/p90=0.35/0.35 ms.
- PID 272546 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.008/0.008 ms.
- PID 272546 V8.GC_MC_INCREMENTAL: n=47, median/p90=0.047/0.253 ms.
- PID 272546 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=47, median/p90=0.004/0.097 ms.
- PID 272546 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=1, median/p90=0.016/0.016 ms.
- PID 272546 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=1, median/p90=0.009/0.009 ms.
- PID 272546 V8.GC_MC_INCREMENTAL_START: n=1, median/p90=1.819/1.819 ms.
- PID 272546 V8.GC_MC_MARK: n=1, median/p90=2.148/2.148 ms.
- PID 272546 V8.GC_MC_MARK_CLIENT_HEAPS: n=1, median/p90=0.003/0.003 ms.
- PID 272546 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=2, median/p90=0.003/0.032 ms.
- PID 272546 V8.GC_MC_MARK_EMBEDDER_TRACING: n=21, median/p90=0.002/0.002 ms.
- PID 272546 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=1, median/p90=0.004/0.004 ms.
- PID 272546 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=1, median/p90=1.881/1.881 ms.
- PID 272546 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=1, median/p90=0.136/0.136 ms.
- PID 272546 V8.GC_MC_MARK_RETAIN_MAPS: n=1, median/p90=0.009/0.009 ms.
- PID 272546 V8.GC_MC_MARK_ROOTS: n=3, median/p90=0.045/0.057 ms.
- PID 272546 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=1, median/p90=0.01/0.01 ms.
- PID 272546 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=20, median/p90=0.007/0.008 ms.
- PID 272546 V8.GC_MC_PROLOGUE: n=1, median/p90=0.012/0.012 ms.
- PID 272546 V8.GC_MC_SWEEP: n=4, median/p90=0.008/0.034 ms.
- PID 272546 V8.GC_MC_SWEEP_NEW_LO: n=1, median/p90=0.011/0.011 ms.
- PID 272546 V8.GC_MC_SWEEP_START_JOBS: n=1, median/p90=0.01/0.01 ms.
- PID 272546 V8.GC_SCAVENGER: n=39, median/p90=0.905/2.972 ms.
- PID 272546 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=147, median/p90=0.144/1.1 ms.
- PID 272546 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=11, median/p90=0.063/0.111 ms.
- PID 272546 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=16, median/p90=0.11/0.265 ms.
- PID 272546 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=39, median/p90=0.008/0.048 ms.
- PID 272546 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=39, median/p90=0.002/0.003 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE: n=39, median/p90=0.88/2.955 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=39, median/p90=0.01/0.025 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=39, median/p90=0.019/0.037 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=68, median/p90=0.024/0.761 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=39, median/p90=0.706/2.774 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=39, median/p90=0.004/0.014 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=39, median/p90=0.068/0.178 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=39, median/p90=0.014/0.177 ms.
- PID 272546 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=39, median/p90=0.014/0.276 ms.
- PID 272546 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=17, median/p90=0.043/0.151 ms.
- PID 272546 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=16, median/p90=0.026/0.215 ms.
- PID 272546 V8.GC_TIME_TO_SAFEPOINT: n=41, median/p90=0.002/0.002 ms.

### firefox / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=4533; GC/CC frame categories=none observed; marker candidates=GCMinor (n=11), LazyPurgePeek (n=5), LazyPurge (n=2).
  - GC/CC marker interval GCMinor [GC / CC]: matched=11, duration median/p90=1.169381000000044/3.0055310000002464 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=2, duration median/p90=0.00046299999939947156/0.01587400000062189 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=2047; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=1827; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=20; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.10710500000095635/0.22579099999984464 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=0.5823959999997896/2.058097999999518 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.0015149999999266583/0.2742760000000999 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=0.5823959999997896/2.058097999999518 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=14; GC/CC frame categories=none observed; marker candidates=CC (n=4), GCMajor (n=2), GCMinor (n=2), GCSlice (n=2).
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.0592610000003333/0.18968199999926583 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=0.6790220000002591/2.6636140000000523 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=2, duration median/p90=0.001509000000623928/0.26724099999955797 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=2, duration median/p90=0.6790220000002591/2.6636140000000523 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=504; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=6), GCMinor (n=6), GCSlice (n=4), LazyPurgePeek (n=4), LazyPurge (n=3), CC (n=2), CCSlice (n=1), GCMajor (n=1).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=6, duration median/p90=0.035233999999036314/0.21899699999994482 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=6, duration median/p90=1.741467000000057/3.428179999999884 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=4, duration median/p90=0.052453000000241445/10.471089999999094 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=3, duration median/p90=0.10743600000023434/0.11600499999985914 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=1, duration median/p90=3.2768959999993967/3.2768959999993967 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=1, duration median/p90=3.305720000000292/3.305720000000292 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=65.29933800000072/65.29933800000072 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=6644; GC/CC frame categories=none observed; marker candidates=GCMinor (n=33), Parallel marking ran (n=15), Parallel marking donated work (n=11), GCSlice (n=10), Parallel marking wait (n=7), ForgetSkippable (n=6), LazyPurgePeek (n=3), CC (n=2), CCSlice (n=2), LazyPurge (n=2), GCMajor (n=1).
  - GC/CC marker interval GCMinor [GC / CC]: matched=33, duration median/p90=1.7384039999997185/3.722458000000188 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=15, duration median/p90=0.10002600000007078/4.023755999999594 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=10, duration median/p90=1.6887520000000222/6.001440000000002 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=7, duration median/p90=0.02301499999975931/0.17402300000048854 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=6, duration median/p90=0.4115750000000844/0.9780510000000504 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=2, duration median/p90=7.077637999999752/7.40064700000039 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=2, duration median/p90=0.0012980000001334702/0.057608000000072934 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=1, duration median/p90=46.03358300000036/46.03358300000036 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=1079.2098370000003/1079.2098370000003 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=19; GC/CC frame categories=none observed; marker candidates=none observed.

### firefox / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=4719; GC/CC frame categories=none observed; marker candidates=GCMinor (n=13), Parallel marking ran (n=13), GCSlice (n=9), Parallel marking donated work (n=7), Parallel marking wait (n=7), LazyPurgePeek (n=3), GCMajor (n=1), LazyPurge (n=1).
  - GC/CC marker interval GCMinor [GC / CC]: matched=13, duration median/p90=1.4695050000000265/2.434339999999793 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=13, duration median/p90=0.03408499999932246/4.666153000000122 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=9, duration median/p90=1.9657940000015515/14.205722000000605 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=7, duration median/p90=0.03195599999889964/0.11362499999995634 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=92.49947299999985/92.49947299999985 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=1, duration median/p90=0.08505000000059226/0.08505000000059226 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=2073; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=1836; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=21; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.1955020000004879/0.222327999999834 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=0.5897189999996044/2.0286590000005162 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.0016630000000077416/0.3853959999996732 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=0.5897189999996044/2.0286590000005162 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=18; GC/CC frame categories=none observed; marker candidates=CC (n=4), GCMajor (n=2), GCMinor (n=2), GCSlice (n=2).
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.06164900000021589/0.09648500000002969 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=0.6368000000002212/1.8922270000002754 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=2, duration median/p90=0.00158599999940634/0.33354899999994814 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=2, duration median/p90=0.6368000000002212/1.8922270000002754 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=464; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=6), GCMinor (n=6), GCSlice (n=4), LazyPurgePeek (n=4), LazyPurge (n=3), CC (n=2), CCSlice (n=1), GCMajor (n=1).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=6, duration median/p90=0.04482400000051712/0.8947629999984201 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=6, duration median/p90=1.5845500000000357/2.8398819999999887 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=4, duration median/p90=0.09204999999928987/10.33473100000083 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=3, duration median/p90=0.19535500000165484/0.2201919999997699 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=1, duration median/p90=4.606288000000859/4.606288000000859 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=1, duration median/p90=4.636279000000286/4.636279000000286 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=48.29259400000046/48.29259400000046 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=6853; GC/CC frame categories=none observed; marker candidates=GCMinor (n=33), Parallel marking ran (n=30), Parallel marking wait (n=18), GCSlice (n=16), Parallel marking donated work (n=15), ForgetSkippable (n=12), CCSlice (n=5), LazyPurgePeek (n=5), CC (n=4), LazyPurge (n=4), GCMajor (n=2).
  - GC/CC marker interval GCMinor [GC / CC]: matched=33, duration median/p90=1.7135070000003907/2.9867380000014236 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=30, duration median/p90=0.15012299999943934/4.790701999999328 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=18, duration median/p90=0.01562000000012631/0.46136999999998807 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=16, duration median/p90=1.467381999999816/10.403384000000187 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=12, duration median/p90=0.3332269999991695/0.8782950000004348 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=5, duration median/p90=6.903336999999738/10.15335099999993 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=4, duration median/p90=0.0314539999999397/0.06610800000089512 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=43.75694800000019/155.46482100000048 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=235.3600749999996/901.3050320000002 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=18; GC/CC frame categories=none observed; marker candidates=none observed.

### chromium / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-59-01-730Z.json)

Heap and DOM counters are kept process-scoped:
- PID 273219: n=2214, JS heap median/p90=51879696/69874088 bytes, first-to-last delta=68307684 bytes, peak=81864084 bytes.
- MajorGC PID 273219: n=1, duration median/p90=8.061/8.061 ms; heap before/after median=44152988/24963744 bytes.
- MinorGC PID 273219: n=38, duration median/p90=0.9/2.917 ms; heap before/after median=27903972/19666328 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 273219 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GCMarkTransitiveClosureFixpoint: n=20, median/p90=0.01/0.012 ms.
- PID 273219 V8.GCReachTransitiveClosureWithEmbedder: n=21, median/p90=0.005/0.005 ms.
- PID 273219 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=1, median/p90=0.007/0.007 ms.
- PID 273219 V8.GC_BACKGROUND_SAFEPOINT: n=4, median/p90=1.765/4.963 ms.
- PID 273219 V8.GC_BACKGROUND_UNPARK: n=3, median/p90=0.486/0.814 ms.
- PID 273219 V8.GC_CONSERVATIVE_STACK_SCANNING: n=1, median/p90=0.002/0.002 ms.
- PID 273219 V8.GC_HEAP_DUMP_STATISTICS: n=39, median/p90=0.002/0.002 ms.
- PID 273219 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=1, median/p90=0.043/0.043 ms.
- PID 273219 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=2, median/p90=0.005/0.167 ms.
- PID 273219 V8.GC_HEAP_EPILOGUE: n=39, median/p90=0.004/0.005 ms.
- PID 273219 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=39, median/p90=0.004/0.005 ms.
- PID 273219 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=39, median/p90=0.007/0.015 ms.
- PID 273219 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=39, median/p90=0.005/0.009 ms.
- PID 273219 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=1, median/p90=0.004/0.004 ms.
- PID 273219 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.009/0.009 ms.
- PID 273219 V8.GC_HEAP_PROLOGUE: n=39, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=39, median/p90=0.002/0.008 ms.
- PID 273219 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 273219 V8.GC_MARK_COMPACTOR: n=1, median/p90=7.879/7.879 ms.
- PID 273219 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=1, median/p90=1.266/1.266 ms.
- PID 273219 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=2, median/p90=0.247/0.254 ms.
- PID 273219 V8.GC_MC_BACKGROUND_MARKING: n=24, median/p90=0.021/10.247 ms.
- PID 273219 V8.GC_MC_BACKGROUND_SWEEPING: n=6, median/p90=0.098/4.465 ms.
- PID 273219 V8.GC_MC_CLEAR: n=1, median/p90=2.441/2.441 ms.
- PID 273219 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=1, median/p90=0.242/0.242 ms.
- PID 273219 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=1, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=1, median/p90=0.002/0.002 ms.
- PID 273219 V8.GC_MC_CLEAR_JOIN_JOB: n=1, median/p90=2.23/2.23 ms.
- PID 273219 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=1, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_MC_CLEAR_MAPS: n=1, median/p90=0.071/0.071 ms.
- PID 273219 V8.GC_MC_CLEAR_STRING_TABLE: n=8, median/p90=0.118/1.354 ms.
- PID 273219 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=1, median/p90=0.084/0.084 ms.
- PID 273219 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=1, median/p90=0.14/0.14 ms.
- PID 273219 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=1, median/p90=0.054/0.054 ms.
- PID 273219 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=1, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=1, median/p90=0.569/0.569 ms.
- PID 273219 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.158/0.158 ms.
- PID 273219 V8.GC_MC_CLEAR_WEAK_LISTS: n=1, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=1, median/p90=0.037/0.037 ms.
- PID 273219 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=1, median/p90=0.196/0.196 ms.
- PID 273219 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=1, median/p90=0.002/0.002 ms.
- PID 273219 V8.GC_MC_COMPLETE_SWEEPING: n=1, median/p90=0.007/0.007 ms.
- PID 273219 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.007/0.007 ms.
- PID 273219 V8.GC_MC_EPILOGUE: n=1, median/p90=0.005/0.005 ms.
- PID 273219 V8.GC_MC_EVACUATE: n=2, median/p90=0.005/3.079 ms.
- PID 273219 V8.GC_MC_EVACUATE_COPY: n=1, median/p90=1.351/1.351 ms.
- PID 273219 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=1, median/p90=1.256/1.256 ms.
- PID 273219 V8.GC_MC_EVACUATE_EPILOGUE: n=1, median/p90=0.005/0.005 ms.
- PID 273219 V8.GC_MC_EVACUATE_PROLOGUE: n=1, median/p90=0.024/0.024 ms.
- PID 273219 V8.GC_MC_EVACUATE_REBALANCE: n=1, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=1, median/p90=1.692/1.692 ms.
- PID 273219 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=1, median/p90=0.003/0.003 ms.
- PID 273219 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=1, median/p90=0.269/0.269 ms.
- PID 273219 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=1, median/p90=0.333/0.333 ms.
- PID 273219 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=1, median/p90=1.048/1.048 ms.
- PID 273219 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=1, median/p90=0.018/0.018 ms.
- PID 273219 V8.GC_MC_FINISH: n=1, median/p90=0.951/0.951 ms.
- PID 273219 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.046/0.046 ms.
- PID 273219 V8.GC_MC_INCREMENTAL: n=118, median/p90=0.048/0.185 ms.
- PID 273219 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=118, median/p90=0.003/0.066 ms.
- PID 273219 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=1, median/p90=0.01/0.01 ms.
- PID 273219 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=1, median/p90=0.007/0.007 ms.
- PID 273219 V8.GC_MC_INCREMENTAL_START: n=1, median/p90=0.243/0.243 ms.
- PID 273219 V8.GC_MC_MARK: n=1, median/p90=0.537/0.537 ms.
- PID 273219 V8.GC_MC_MARK_CLIENT_HEAPS: n=1, median/p90=0.002/0.002 ms.
- PID 273219 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=2, median/p90=0.004/0.025 ms.
- PID 273219 V8.GC_MC_MARK_EMBEDDER_TRACING: n=21, median/p90=0.002/0.002 ms.
- PID 273219 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=1, median/p90=0.004/0.004 ms.
- PID 273219 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=1, median/p90=0.255/0.255 ms.
- PID 273219 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=1, median/p90=0.145/0.145 ms.
- PID 273219 V8.GC_MC_MARK_RETAIN_MAPS: n=1, median/p90=0.007/0.007 ms.
- PID 273219 V8.GC_MC_MARK_ROOTS: n=3, median/p90=0.055/0.057 ms.
- PID 273219 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=1, median/p90=0.01/0.01 ms.
- PID 273219 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=20, median/p90=0.007/0.008 ms.
- PID 273219 V8.GC_MC_PROLOGUE: n=1, median/p90=0.01/0.01 ms.
- PID 273219 V8.GC_MC_SWEEP: n=5, median/p90=0.008/0.046 ms.
- PID 273219 V8.GC_MC_SWEEP_NEW_LO: n=1, median/p90=0.008/0.008 ms.
- PID 273219 V8.GC_MC_SWEEP_START_JOBS: n=1, median/p90=0.606/0.606 ms.
- PID 273219 V8.GC_SCAVENGER: n=38, median/p90=0.796/2.804 ms.
- PID 273219 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=139, median/p90=0.158/1.235 ms.
- PID 273219 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=11, median/p90=0.056/0.238 ms.
- PID 273219 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=18, median/p90=0.099/0.162 ms.
- PID 273219 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=38, median/p90=0.006/0.044 ms.
- PID 273219 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=38, median/p90=0.002/0.003 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE: n=38, median/p90=0.78/2.779 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=38, median/p90=0.01/0.023 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=38, median/p90=0.017/0.04 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=45, median/p90=0.016/1.306 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=38, median/p90=0.701/2.398 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=38, median/p90=0.004/0.015 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=38, median/p90=0.097/0.348 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=38, median/p90=0.014/0.283 ms.
- PID 273219 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=38, median/p90=0.007/0.188 ms.
- PID 273219 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=16, median/p90=0.025/0.282 ms.
- PID 273219 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=16, median/p90=0.029/0.17 ms.
- PID 273219 V8.GC_TIME_TO_SAFEPOINT: n=40, median/p90=0.002/0.007 ms.

### chromium / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-59-14-752Z.json)

Heap and DOM counters are kept process-scoped:
- PID 273404: n=2215, JS heap median/p90=52222448/69490780 bytes, first-to-last delta=66448024 bytes, peak=80219020 bytes.
- MajorGC PID 273404: n=1, duration median/p90=7.163/7.163 ms; heap before/after median=36383304/24999752 bytes.
- MinorGC PID 273404: n=39, duration median/p90=1.054/3.163 ms; heap before/after median=28001436/19821116 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 273404 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GCMarkTransitiveClosureFixpoint: n=20, median/p90=0.01/0.013 ms.
- PID 273404 V8.GCReachTransitiveClosureWithEmbedder: n=21, median/p90=0.005/0.005 ms.
- PID 273404 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=1, median/p90=0.007/0.007 ms.
- PID 273404 V8.GC_BACKGROUND_SAFEPOINT: n=3, median/p90=0.409/4.236 ms.
- PID 273404 V8.GC_BACKGROUND_UNPARK: n=6, median/p90=0.587/9.241 ms.
- PID 273404 V8.GC_CONSERVATIVE_STACK_SCANNING: n=1, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_HEAP_DUMP_STATISTICS: n=40, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=1, median/p90=0.048/0.048 ms.
- PID 273404 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=2, median/p90=0.005/0.164 ms.
- PID 273404 V8.GC_HEAP_EPILOGUE: n=40, median/p90=0.004/0.005 ms.
- PID 273404 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=40, median/p90=0.004/0.005 ms.
- PID 273404 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=40, median/p90=0.007/0.009 ms.
- PID 273404 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=40, median/p90=0.005/0.009 ms.
- PID 273404 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=1, median/p90=0.004/0.004 ms.
- PID 273404 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.009/0.009 ms.
- PID 273404 V8.GC_HEAP_PROLOGUE: n=40, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=40, median/p90=0.002/0.003 ms.
- PID 273404 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 273404 V8.GC_MARK_COMPACTOR: n=1, median/p90=6.986/6.986 ms.
- PID 273404 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=2, median/p90=0.704/0.885 ms.
- PID 273404 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=3, median/p90=0.147/0.161 ms.
- PID 273404 V8.GC_MC_BACKGROUND_MARKING: n=29, median/p90=0.018/7.575 ms.
- PID 273404 V8.GC_MC_BACKGROUND_SWEEPING: n=8, median/p90=0.011/3.23 ms.
- PID 273404 V8.GC_MC_CLEAR: n=1, median/p90=1.104/1.104 ms.
- PID 273404 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=1, median/p90=0.056/0.056 ms.
- PID 273404 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=1, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=1, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_CLEAR_JOIN_JOB: n=1, median/p90=0.9/0.9 ms.
- PID 273404 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=1, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_CLEAR_MAPS: n=1, median/p90=0.078/0.078 ms.
- PID 273404 V8.GC_MC_CLEAR_STRING_TABLE: n=8, median/p90=0.126/0.139 ms.
- PID 273404 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=1, median/p90=0.075/0.075 ms.
- PID 273404 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=1, median/p90=0.11/0.11 ms.
- PID 273404 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=1, median/p90=0.042/0.042 ms.
- PID 273404 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=1, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=1, median/p90=0.462/0.462 ms.
- PID 273404 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.174/0.174 ms.
- PID 273404 V8.GC_MC_CLEAR_WEAK_LISTS: n=1, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=1, median/p90=0.033/0.033 ms.
- PID 273404 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=1, median/p90=0.257/0.257 ms.
- PID 273404 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=1, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_MC_COMPLETE_SWEEPING: n=1, median/p90=0.015/0.015 ms.
- PID 273404 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.007/0.007 ms.
- PID 273404 V8.GC_MC_EPILOGUE: n=1, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_MC_EVACUATE: n=2, median/p90=0.006/2.646 ms.
- PID 273404 V8.GC_MC_EVACUATE_COPY: n=1, median/p90=0.98/0.98 ms.
- PID 273404 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=1, median/p90=0.871/0.871 ms.
- PID 273404 V8.GC_MC_EVACUATE_EPILOGUE: n=1, median/p90=0.005/0.005 ms.
- PID 273404 V8.GC_MC_EVACUATE_PROLOGUE: n=1, median/p90=0.053/0.053 ms.
- PID 273404 V8.GC_MC_EVACUATE_REBALANCE: n=1, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=1, median/p90=1.598/1.598 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=1, median/p90=0.003/0.003 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=1, median/p90=0.178/0.178 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=1, median/p90=0.266/0.266 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=1, median/p90=0.234/0.234 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=1, median/p90=1.037/1.037 ms.
- PID 273404 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=1, median/p90=0.039/0.039 ms.
- PID 273404 V8.GC_MC_FINISH: n=1, median/p90=0.396/0.396 ms.
- PID 273404 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.008/0.008 ms.
- PID 273404 V8.GC_MC_INCREMENTAL: n=79, median/p90=0.065/0.261 ms.
- PID 273404 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=79, median/p90=0.009/0.115 ms.
- PID 273404 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=1, median/p90=0.011/0.011 ms.
- PID 273404 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=1, median/p90=0.008/0.008 ms.
- PID 273404 V8.GC_MC_INCREMENTAL_START: n=1, median/p90=0.3/0.3 ms.
- PID 273404 V8.GC_MC_MARK: n=1, median/p90=1.883/1.883 ms.
- PID 273404 V8.GC_MC_MARK_CLIENT_HEAPS: n=1, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=2, median/p90=0.004/0.024 ms.
- PID 273404 V8.GC_MC_MARK_EMBEDDER_TRACING: n=21, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=1, median/p90=0.004/0.004 ms.
- PID 273404 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=1, median/p90=1.609/1.609 ms.
- PID 273404 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=1, median/p90=0.136/0.136 ms.
- PID 273404 V8.GC_MC_MARK_RETAIN_MAPS: n=1, median/p90=0.008/0.008 ms.
- PID 273404 V8.GC_MC_MARK_ROOTS: n=3, median/p90=0.046/0.072 ms.
- PID 273404 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=1, median/p90=0.01/0.01 ms.
- PID 273404 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=20, median/p90=0.007/0.009 ms.
- PID 273404 V8.GC_MC_PROLOGUE: n=1, median/p90=0.011/0.011 ms.
- PID 273404 V8.GC_MC_SWEEP: n=5, median/p90=0.009/0.05 ms.
- PID 273404 V8.GC_MC_SWEEP_NEW_LO: n=1, median/p90=0.002/0.002 ms.
- PID 273404 V8.GC_MC_SWEEP_START_JOBS: n=1, median/p90=0.011/0.011 ms.
- PID 273404 V8.GC_SCAVENGER: n=39, median/p90=0.952/3.027 ms.
- PID 273404 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=135, median/p90=0.154/1.071 ms.
- PID 273404 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=11, median/p90=0.077/0.119 ms.
- PID 273404 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=17, median/p90=0.138/0.226 ms.
- PID 273404 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=39, median/p90=0.007/0.059 ms.
- PID 273404 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=39, median/p90=0.002/0.003 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE: n=39, median/p90=0.928/3.01 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=39, median/p90=0.01/0.022 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=39, median/p90=0.02/0.038 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=63, median/p90=0.03/1.068 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=39, median/p90=0.831/2.673 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=39, median/p90=0.004/0.016 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=39, median/p90=0.068/0.192 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=39, median/p90=0.01/0.167 ms.
- PID 273404 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=39, median/p90=0.012/0.357 ms.
- PID 273404 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=17, median/p90=0.028/0.208 ms.
- PID 273404 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=17, median/p90=0.028/0.267 ms.
- PID 273404 V8.GC_TIME_TO_SAFEPOINT: n=41, median/p90=0.002/0.002 ms.

### firefox / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=4530; GC/CC frame categories=none observed; marker candidates=GCMinor (n=12), LazyPurgePeek (n=6), LazyPurge (n=2).
  - GC/CC marker interval GCMinor [GC / CC]: matched=12, duration median/p90=1.138412999999673/2.5356749999998556 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=2, duration median/p90=0.020843000000240863/0.18166699999983393 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=1988; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=1809; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=20; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.13117999999940366/0.41298099999949045 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=1.2099260000004506/3.343141999999716 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.0018029999991995282/0.20824500000071566 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=1.2099260000004506/3.343141999999716 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=23; GC/CC frame categories=none observed; marker candidates=CC (n=4), GCMajor (n=2), GCMinor (n=2), GCSlice (n=2).
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.06082400000013877/0.23491699999976845 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=0.728251000000455/2.0835690000003524 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=2, duration median/p90=0.0014019999998708954/0.25783900000078575 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=2, duration median/p90=0.728251000000455/2.0835690000003524 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=485; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=6), GCMinor (n=6), GCSlice (n=4), LazyPurgePeek (n=4), LazyPurge (n=3), CC (n=2), CCSlice (n=1), GCMajor (n=1).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=6, duration median/p90=0.09592200000042794/0.22049499999957334 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=6, duration median/p90=1.487903999999844/5.172622000000047 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=4, duration median/p90=0.052174999998896965/11.243506999999227 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=3, duration median/p90=0.1301450000009936/0.18321199999991222 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=1, duration median/p90=4.19372999999905/4.19372999999905 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=1, duration median/p90=4.222921000000497/4.222921000000497 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=66.00761899999998/66.00761899999998 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=6734; GC/CC frame categories=none observed; marker candidates=GCMinor (n=36), Parallel marking ran (n=31), Parallel marking wait (n=19), Parallel marking donated work (n=18), GCSlice (n=17), ForgetSkippable (n=12), LazyPurgePeek (n=6), LazyPurge (n=5), CC (n=4), CCSlice (n=4), GCMajor (n=2).
  - GC/CC marker interval GCMinor [GC / CC]: matched=36, duration median/p90=1.5272150000000693/3.8394200000002456 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=31, duration median/p90=0.22497300000031828/2.684712999999647 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=19, duration median/p90=0.010693999999602966/0.7547899999999572 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=17, duration median/p90=1.7134319999995569/9.939787000000251 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=12, duration median/p90=0.27377100000012433/0.7442440000004353 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=5, duration median/p90=0.046224000000620435/0.057338000000527245 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=4, duration median/p90=4.895469000000048/14.390484999999899 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=44.528629000000365/47.23463599999923 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=235.16463600000043/889.4942609999998 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=18; GC/CC frame categories=none observed; marker candidates=none observed.

### firefox / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.profile.json)

GC/CC category sample count: 0; sampled-time estimate: 0 ms.
- Parent Process / GeckoMain: eventDelay samples=4630; GC/CC frame categories=none observed; marker candidates=GCMinor (n=12), LazyPurgePeek (n=3), LazyPurge (n=1).
  - GC/CC marker interval GCMinor [GC / CC]: matched=12, duration median/p90=1.346975000000043/2.420478000000003 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=1, duration median/p90=0.01843300000018644/0.01843300000018644 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Parent Process / Renderer: eventDelay samples=2084; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / Compositor: eventDelay samples=1799; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / CanvasRenderer: eventDelay samples=4; GC/CC frame categories=none observed; marker candidates=none observed.
- Parent Process / DOM Worker: eventDelay samples=21; GC/CC frame categories=none observed; marker candidates=CC (n=6), GCMajor (n=3), GCMinor (n=3), GCSlice (n=3).
  - GC/CC marker interval CC [GC / CC]: matched=3, duration median/p90=0.20486299999993207/0.2619910000012169 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=3, duration median/p90=1.9981889999999112/2.83008400000017 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=3, duration median/p90=0.0013319999998202547/0.22495799999978772 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=3, duration median/p90=1.9981889999999112/2.83008400000017 ms, unmatched start/end=0/0.
- Parent Process / DOM Worker: eventDelay samples=22; GC/CC frame categories=none observed; marker candidates=CC (n=4), GCMajor (n=2), GCMinor (n=2), GCSlice (n=2).
  - GC/CC marker interval CC [GC / CC]: matched=2, duration median/p90=0.06521999999949912/0.12724600000001374 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=2, duration median/p90=1.8637690000005023/5.340198999999302 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=2, duration median/p90=0.0022589999998672283/0.2609859999993205 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=2, duration median/p90=1.8637690000005023/5.340198999999302 ms, unmatched start/end=0/0.
- WebExtensions / GeckoMain: eventDelay samples=511; GC/CC frame categories=none observed; marker candidates=ForgetSkippable (n=6), GCMinor (n=6), LazyPurge (n=5), LazyPurgePeek (n=5), GCSlice (n=4), CC (n=2), CCSlice (n=1), GCMajor (n=1).
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=6, duration median/p90=0.044659999999566935/0.21193599999969592 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMinor [GC / CC]: matched=6, duration median/p90=1.5590500000000702/3.5489269999998214 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=5, duration median/p90=0.09260100000028615/0.11839800000052492 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=4, duration median/p90=0.07870600000023842/13.072039000000586 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=1, duration median/p90=3.463724999999613/3.463724999999613 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=1, duration median/p90=3.4910319999999047/3.4910319999999047 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=71.53127000000131/71.53127000000131 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Web Content / GeckoMain: eventDelay samples=6781; GC/CC frame categories=none observed; marker candidates=GCMinor (n=41), Parallel marking ran (n=13), ForgetSkippable (n=8), GCSlice (n=8), Parallel marking donated work (n=8), Parallel marking wait (n=7), CCSlice (n=3), LazyPurgePeek (n=3), CC (n=2), LazyPurge (n=2), GCMajor (n=1).
  - GC/CC marker interval GCMinor [GC / CC]: matched=41, duration median/p90=1.2190769999997428/4.441308999999819 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking ran [GC / CC]: matched=13, duration median/p90=0.06562099999973725/4.410836999999447 ms, unmatched start/end=0/0.
  - GC/CC marker interval ForgetSkippable [GC / CC]: matched=8, duration median/p90=0.4719359999999142/1.5033979999998337 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCSlice [GC / CC]: matched=8, duration median/p90=2.2975530000003346/7.402936999999838 ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking wait [GC / CC]: matched=7, duration median/p90=0.009242999999514723/0.022721999999703257 ms, unmatched start/end=0/0.
  - GC/CC marker interval CCSlice [GC / CC]: matched=3, duration median/p90=5.2970460000005914/5.411031999999977 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurge [GC / CC]: matched=2, duration median/p90=0.0013659999999617867/0.05029699999977311 ms, unmatched start/end=0/0.
  - GC/CC marker interval CC [GC / CC]: matched=1, duration median/p90=80.19776900000033/80.19776900000033 ms, unmatched start/end=0/0.
  - GC/CC marker interval GCMajor [GC / CC]: matched=1, duration median/p90=688.3815949999998/688.3815949999998 ms, unmatched start/end=0/0.
  - GC/CC marker interval LazyPurgePeek [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
  - GC/CC marker interval Parallel marking donated work [GC / CC]: matched=0, duration median/p90=n/a/n/a ms, unmatched start/end=0/0.
- Utility Process / GeckoMain: eventDelay samples=18; GC/CC frame categories=none observed; marker candidates=none observed.

### chromium / tree-expand-collapse (tree-expand-collapse-2026-12-28T01-59-56-859Z.json)

Heap and DOM counters are kept process-scoped:
- PID 274072: n=2214, JS heap median/p90=51996912/70244012 bytes, first-to-last delta=68857528 bytes, peak=82390436 bytes.
- MajorGC PID 274072: n=1, duration median/p90=6.174/6.174 ms; heap before/after median=45266904/24963676 bytes.
- MinorGC PID 274072: n=38, duration median/p90=1.005/2.794 ms; heap before/after median=27882824/19682312 bytes.
Detailed V8 GC phase spans (do not sum nested phases):
- PID 274072 V8.GCMarkCompactorMarkingSummary: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GCMarkCompactorSummary: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GCMarkTransitiveClosureFixpoint: n=20, median/p90=0.01/0.016 ms.
- PID 274072 V8.GCReachTransitiveClosureWithEmbedder: n=21, median/p90=0.004/0.005 ms.
- PID 274072 V8.GCShouldWaitForTask: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GCSpeedSummary: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GCTraceGCNVP: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GCTryInitializeTaskTimeout: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GCUpdateAllocationLimits: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GC_BACKGROUND_FULL_ARRAY_BUFFER_SWEEP: n=1, median/p90=0.008/0.008 ms.
- PID 274072 V8.GC_BACKGROUND_SAFEPOINT: n=1, median/p90=0.946/0.946 ms.
- PID 274072 V8.GC_BACKGROUND_UNPARK: n=5, median/p90=1.538/6.555 ms.
- PID 274072 V8.GC_CONSERVATIVE_STACK_SCANNING: n=1, median/p90=0.002/0.002 ms.
- PID 274072 V8.GC_HEAP_DUMP_STATISTICS: n=39, median/p90=0.002/0.003 ms.
- PID 274072 V8.GC_HEAP_EMBEDDER_TRACING_EPILOGUE: n=1, median/p90=0.043/0.043 ms.
- PID 274072 V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED: n=2, median/p90=0.012/0.166 ms.
- PID 274072 V8.GC_HEAP_EPILOGUE: n=39, median/p90=0.004/0.006 ms.
- PID 274072 V8.GC_HEAP_EPILOGUE_SAFEPOINT: n=39, median/p90=0.004/0.005 ms.
- PID 274072 V8.GC_HEAP_EXTERNAL_EPILOGUE: n=39, median/p90=0.007/0.011 ms.
- PID 274072 V8.GC_HEAP_EXTERNAL_PROLOGUE: n=39, median/p90=0.005/0.009 ms.
- PID 274072 V8.GC_HEAP_EXTERNAL_SECOND_PASS_CALLBACKS: n=1, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_HEAP_EXTERNAL_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.016/0.016 ms.
- PID 274072 V8.GC_HEAP_PROLOGUE: n=39, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_HEAP_PROLOGUE_SAFEPOINT: n=39, median/p90=0.002/0.003 ms.
- PID 274072 V8.GC_Heap_Stats: n=0, median/p90=n/a/n/a ms.
- PID 274072 V8.GC_MARK_COMPACTOR: n=1, median/p90=5.97/5.97 ms.
- PID 274072 V8.GC_MC_BACKGROUND_EVACUATE_COPY: n=2, median/p90=0.986/0.991 ms.
- PID 274072 V8.GC_MC_BACKGROUND_EVACUATE_UPDATE_POINTERS: n=3, median/p90=0.166/0.175 ms.
- PID 274072 V8.GC_MC_BACKGROUND_MARKING: n=23, median/p90=0.021/5.843 ms.
- PID 274072 V8.GC_MC_BACKGROUND_SWEEPING: n=8, median/p90=0.011/3.279 ms.
- PID 274072 V8.GC_MC_CLEAR: n=1, median/p90=1.284/1.284 ms.
- PID 274072 V8.GC_MC_CLEAR_EXTERNAL_STRING_TABLE: n=1, median/p90=0.06/0.06 ms.
- PID 274072 V8.GC_MC_CLEAR_FLUSHABLE_BYTECODE: n=1, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_MC_CLEAR_FLUSHED_JS_FUNCTIONS: n=1, median/p90=0.002/0.002 ms.
- PID 274072 V8.GC_MC_CLEAR_JOIN_JOB: n=1, median/p90=1.064/1.064 ms.
- PID 274072 V8.GC_MC_CLEAR_JS_WEAK_REFERENCES: n=1, median/p90=0.002/0.002 ms.
- PID 274072 V8.GC_MC_CLEAR_MAPS: n=1, median/p90=0.07/0.07 ms.
- PID 274072 V8.GC_MC_CLEAR_STRING_TABLE: n=8, median/p90=0.117/0.267 ms.
- PID 274072 V8.GC_MC_CLEAR_SWEEP_EXTERNAL_POINTER_TABLE: n=1, median/p90=0.071/0.071 ms.
- PID 274072 V8.GC_MC_CLEAR_SWEEP_JS_DISPATCH_TABLE: n=1, median/p90=0.091/0.091 ms.
- PID 274072 V8.GC_MC_CLEAR_SWEEP_TRUSTED_POINTER_TABLE: n=1, median/p90=0.046/0.046 ms.
- PID 274072 V8.GC_MC_CLEAR_SWEEP_WASM_CODE_POINTER_TABLE: n=1, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_MC_CLEAR_WEAK_COLLECTIONS: n=1, median/p90=0.459/0.459 ms.
- PID 274072 V8.GC_MC_CLEAR_WEAK_GLOBAL_HANDLES: n=1, median/p90=0.642/0.642 ms.
- PID 274072 V8.GC_MC_CLEAR_WEAK_LISTS: n=1, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_MC_CLEAR_WEAK_REFERENCES_NON_TRIVIAL: n=1, median/p90=0.047/0.047 ms.
- PID 274072 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRIVIAL: n=1, median/p90=0.152/0.152 ms.
- PID 274072 V8.GC_MC_CLEAR_WEAK_REFERENCES_TRUSTED: n=1, median/p90=0.004/0.004 ms.
- PID 274072 V8.GC_MC_COMPLETE_SWEEPING: n=1, median/p90=0.007/0.007 ms.
- PID 274072 V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.008/0.008 ms.
- PID 274072 V8.GC_MC_EPILOGUE: n=1, median/p90=0.004/0.004 ms.
- PID 274072 V8.GC_MC_EVACUATE: n=2, median/p90=0.005/3.237 ms.
- PID 274072 V8.GC_MC_EVACUATE_COPY: n=1, median/p90=1.33/1.33 ms.
- PID 274072 V8.GC_MC_EVACUATE_COPY_PARALLEL: n=1, median/p90=0.882/0.882 ms.
- PID 274072 V8.GC_MC_EVACUATE_EPILOGUE: n=1, median/p90=0.006/0.006 ms.
- PID 274072 V8.GC_MC_EVACUATE_PROLOGUE: n=1, median/p90=0.026/0.026 ms.
- PID 274072 V8.GC_MC_EVACUATE_REBALANCE: n=1, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS: n=1, median/p90=1.867/1.867 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS_CLIENT_HEAPS: n=1, median/p90=0.005/0.005 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS_PARALLEL: n=1, median/p90=0.206/0.206 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS_POINTER_TABLES: n=1, median/p90=0.264/0.264 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS_SLOTS_MAIN: n=1, median/p90=0.255/0.255 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS_TO_NEW_ROOTS: n=1, median/p90=1.294/1.294 ms.
- PID 274072 V8.GC_MC_EVACUATE_UPDATE_POINTERS_WEAK: n=1, median/p90=0.029/0.029 ms.
- PID 274072 V8.GC_MC_FINISH: n=1, median/p90=0.381/0.381 ms.
- PID 274072 V8.GC_MC_FINISH_SWEEP_ARRAY_BUFFERS: n=1, median/p90=0.009/0.009 ms.
- PID 274072 V8.GC_MC_INCREMENTAL: n=74, median/p90=0.047/0.177 ms.
- PID 274072 V8.GC_MC_INCREMENTAL_EMBEDDER_TRACING: n=74, median/p90=0.007/0.075 ms.
- PID 274072 V8.GC_MC_INCREMENTAL_EXTERNAL_EPILOGUE: n=1, median/p90=0.009/0.009 ms.
- PID 274072 V8.GC_MC_INCREMENTAL_EXTERNAL_PROLOGUE: n=1, median/p90=0.007/0.007 ms.
- PID 274072 V8.GC_MC_INCREMENTAL_START: n=1, median/p90=0.251/0.251 ms.
- PID 274072 V8.GC_MC_MARK: n=1, median/p90=0.47/0.47 ms.
- PID 274072 V8.GC_MC_MARK_CLIENT_HEAPS: n=1, median/p90=0.003/0.003 ms.
- PID 274072 V8.GC_MC_MARK_EMBEDDER_PROLOGUE: n=2, median/p90=0.003/0.025 ms.
- PID 274072 V8.GC_MC_MARK_EMBEDDER_TRACING: n=21, median/p90=0.002/0.002 ms.
- PID 274072 V8.GC_MC_MARK_FINISH_INCREMENTAL: n=1, median/p90=0.004/0.004 ms.
- PID 274072 V8.GC_MC_MARK_FULL_CLOSURE_PARALLEL: n=1, median/p90=0.204/0.204 ms.
- PID 274072 V8.GC_MC_MARK_FULL_CLOSURE_SERIAL: n=1, median/p90=0.135/0.135 ms.
- PID 274072 V8.GC_MC_MARK_RETAIN_MAPS: n=1, median/p90=0.01/0.01 ms.
- PID 274072 V8.GC_MC_MARK_ROOTS: n=3, median/p90=0.043/0.055 ms.
- PID 274072 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_LINEAR: n=1, median/p90=0.009/0.009 ms.
- PID 274072 V8.GC_MC_MARK_WEAK_CLOSURE_EPHEMERON_MARKING: n=20, median/p90=0.007/0.013 ms.
- PID 274072 V8.GC_MC_PROLOGUE: n=1, median/p90=0.011/0.011 ms.
- PID 274072 V8.GC_MC_SWEEP: n=5, median/p90=0.011/0.033 ms.
- PID 274072 V8.GC_MC_SWEEP_NEW_LO: n=1, median/p90=0.007/0.007 ms.
- PID 274072 V8.GC_MC_SWEEP_START_JOBS: n=1, median/p90=0.01/0.01 ms.
- PID 274072 V8.GC_SCAVENGER: n=38, median/p90=0.864/2.664 ms.
- PID 274072 V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL: n=135, median/p90=0.151/1.183 ms.
- PID 274072 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=7, median/p90=0.075/0.238 ms.
- PID 274072 V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL: n=14, median/p90=0.106/0.184 ms.
- PID 274072 V8.GC_SCAVENGER_FREE_REMEMBERED_SET: n=38, median/p90=0.007/0.045 ms.
- PID 274072 V8.GC_SCAVENGER_RESIZE_NEW_SPACE: n=38, median/p90=0.002/0.004 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE: n=38, median/p90=0.834/2.646 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES: n=38, median/p90=0.011/0.023 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_FINALIZE: n=38, median/p90=0.021/0.045 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_PARALLEL: n=69, median/p90=0.008/1.094 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE: n=38, median/p90=0.713/2.474 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED: n=38, median/p90=0.004/0.015 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_ROOTS: n=38, median/p90=0.065/0.196 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY: n=38, median/p90=0.01/0.219 ms.
- PID 274072 V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS: n=38, median/p90=0.007/0.206 ms.
- PID 274072 V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL: n=14, median/p90=0.029/0.198 ms.
- PID 274072 V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL: n=16, median/p90=0.025/0.185 ms.
- PID 274072 V8.GC_TIME_TO_SAFEPOINT: n=40, median/p90=0.002/0.002 ms.


## Repeated ABBA order

- keyboard-autorepeat: chromium → firefox → firefox → chromium → chromium → firefox → firefox → chromium; complete ABBA blocks: 2; two-block campaign: present.
- tree-expand-collapse: chromium → firefox → firefox → chromium → chromium → firefox → firefox → chromium; complete ABBA blocks: 2; two-block campaign: present.

## Pure Node baseline

Comparable for graph/tree structure only: **yes**. SPA summaries checked: 16; tree captures: 8.
Keyboard navigation comparison: **not comparable by design** — The Node baseline executes a fixed number of navigation commands; browser keyboard-autorepeat is a timed synthetic event stream whose processed command count is measured, not fixed.

## Interpretation constraints

- Isolation sidecar, typed SPA workload summary, raw artefact integrity, and native-profiler decoding are independent evidence admissions; native parsing failure does not invalidate an independently captured User Timing summary.
- Campaign execution status and exact subprocess diagnostics are recorded in campaign-manifest.json; stdout/stderr and chronological event logs remain beside the raw captures.
- Tree workloads are cross-browser comparable only when both browsers agree on graph, fork, viewport, collapsed/expanded DOM and layout witnesses. Timed autorepeat is separately characterized as delivered input and processed navigation; it is not an equivalent fixed-command workload when the resulting paths differ.
- The fixed-cursor TreeWidget presentation milestone is independently decoded from timed-autorepeat equivalence, but its capture provenance still requires an admitted isolation sidecar. Visible line count means mainline node-circle centres inside the effective scrollport/page clipping rectangle; partial intersections and viewport geometry are retained separately.
- Host X11 framebuffer/output geometry and page viewport are separate workload-environment inputs. Browser Screen API dimensions and outer-window geometry remain per-capture presentation observations and are not tree workload equality keys.
- Chromium PipelineReporter measures browser pipeline latency-to-present, not isolated CPU or paint time.
- Gecko function costs are statistical sampler estimates (sample count multiplied by the configured interval), not exact function execution durations.
- Gecko GC-like marker names are candidates only; marker counts are not GC pause durations unless a separately validated duration field is available.
- Chromium LongTasks are not GC events. V8 CPU sample weights, Gecko stack samples, browser frame latency, and DOM/Vue measures are separate evidence surfaces.
- The pure Node fixed-command navigation baseline is not compared with browser timed-autorepeat. Node/browser structural comparison is limited to the graph and tree expansion witnesses.
- Cross-browser timing attribution requires explicit product/version/executable identity and proof that both browser processes ran on the same capture host; CDP attachment does not establish the peer process host.
- This report never declares a browser faster. Interpretation requires the matching fixture, environment, phase windows, repeated distributions, and ADR-0009 review.

