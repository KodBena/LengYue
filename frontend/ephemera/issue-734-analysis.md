# Issue #734 capture analysis

Generated: 2026-12-28T06:51:04.807Z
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

Full campaign admissible: producer ledger, sidecars, SPA workloads, fixed-cursor presentation witnesses, native artifact parsing, workload-scoped tree attribution, ABBA blocks, and baseline evidence passed.
Independent SPA evidence: **admitted** (16/16 capture summaries admitted).
Native artifact parsing: **admitted** (16/16 raw profiles/traces parsed).
Tree native workload attribution: **admitted** (8/8 tree captures scoped to their per-sample windows).
Fixed-cursor TreeWidget presentation evidence: **admitted** (8/8 keyboard captures admitted).


## Capture admission

| Browser | Mode | X11 display witness | Scenario | Overall | Sidecar | SPA evidence | Presentation milestone | Native parse | Native workload scope | Artefact | Reason(s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-52-25-022Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-53-11-116Z-270597.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-53-53-388Z-270899.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-54-35-519Z.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-55-22-145Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-56-08-392Z-271619.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-56-50-814Z-271903.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | keyboard-autorepeat | valid | admitted | admitted | admitted | admitted | admitted | keyboard-autorepeat-2026-12-28T01-57-33-148Z.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-58-19-743Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-59-01-730Z.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-59-14-752Z.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.profile.json | — |
| firefox | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.profile.json | — |
| chromium | headed | X11 :0.0 · 1280×800 · Virtual-1 · page visible | tree-expand-collapse | valid | admitted | admitted | not-applicable | admitted | admitted | tree-expand-collapse-2026-12-28T01-59-56-859Z.json | — |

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

## Native workload-scoped CPU and GC evidence

### chromium 159.0.8154.112 — tree-expand-collapse-2026-12-28T01-58-19-743Z.isolation.json

#### sample-1 (2265373081124–2265373881102 µs)

- V8 profile PID 272546, sampled TID 272546, profile 0x1: n=6101, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=887, sample-weight estimate=116.30560334371415 ms.
  - self (program) (): n=822, sample-weight estimate=107.78264481232586 ms.
  - self (idle) (): n=737, sample-weight estimate=96.63723750204885 ms.
  - self getBoundingClientRect (): n=419, sample-weight estimate=54.94030191771841 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=179, sample-weight estimate=23.470916571053927 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=169, sample-weight estimate=22.15969218160957 ms.
  - self mark (): n=91, sample-weight estimate=11.932141943943616 ms.
  - self measure (): n=91, sample-weight estimate=11.932141943943616 ms.
- GC collector MinorGC PID 272546: n=1, duration median/p90=1.761/1.761 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED PID 272546: n=1, median/p90=0.173/0.173 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 272546: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 272546: n=1, median/p90=0.011/0.011 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEPING PID 272546: n=1, median/p90=0.019/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS PID 272546: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_SWEEP PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 272546: n=1, median/p90=1.345/1.345 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 272546: n=3, median/p90=0.311/0.52 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.069/0.069 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=2, median/p90=0.095/0.11 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 272546: n=1, median/p90=0.03/0.03 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 272546: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 272546: n=1, median/p90=1.321/1.321 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 272546: n=1, median/p90=0.018/0.018 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 272546: n=1, median/p90=0.013/0.013 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 272546: n=2, median/p90=0.053/0.509 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 272546: n=1, median/p90=0.691/0.691 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 272546: n=1, median/p90=0.014/0.014 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 272546: n=1, median/p90=0.083/0.083 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 272546: n=1, median/p90=0.149/0.149 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 272546: n=1, median/p90=0.276/0.276 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.117/0.117 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=1, median/p90=0.118/0.118 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-2 (2265373881241–2265374681497 µs)

- V8 profile PID 272546, sampled TID 272546, profile 0x1: n=6043, sample-weight estimate=unavailable ms.
  - self (idle) (): n=855, sample-weight estimate=113.22503392354791 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=845, sample-weight estimate=111.90076452093331 ms.
  - self (program) (): n=772, sample-weight estimate=102.23359788184676 ms.
  - self getBoundingClientRect (): n=423, sample-weight estimate=56.01659573059739 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=177, sample-weight estimate=23.43956842627834 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=171, sample-weight estimate=22.645006784709583 ms.
  - self  (http://localhost:5173/src/components/tree/TreeWidget.vue): n=94, sample-weight estimate=12.448132384577196 ms.
  - self mark (): n=90, sample-weight estimate=11.918424623531358 ms.
- GC collector MinorGC PID 272546: n=2, duration median/p90=1.764/2.036 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 272546: n=2, median/p90=0.002/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 272546: n=2, median/p90=0.005/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 272546: n=2, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 272546: n=2, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 272546: n=2, median/p90=0.004/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 272546: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 272546: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 272546: n=2, median/p90=1.622/1.909 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 272546: n=8, median/p90=0.584/1.023 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=2, median/p90=0.091/0.096 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=3, median/p90=0.235/0.269 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 272546: n=2, median/p90=0.051/0.061 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 272546: n=2, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 272546: n=2, median/p90=1.586/1.882 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 272546: n=2, median/p90=0.025/0.028 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 272546: n=2, median/p90=0.023/0.048 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 272546: n=4, median/p90=0.074/0.899 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 272546: n=2, median/p90=0.855/1.101 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 272546: n=2, median/p90=0.014/0.017 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 272546: n=2, median/p90=0.146/0.17 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 272546: n=2, median/p90=0.166/0.189 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 272546: n=2, median/p90=0.276/0.327 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=2, median/p90=0.123/0.151 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=2, median/p90=0.154/0.249 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 272546: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-3 (2265374681543–2265375482149 µs)

- V8 profile PID 272546, sampled TID 272546, profile 0x1: n=6056, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=875, sample-weight estimate=115.67540455746366 ms.
  - self (program) (): n=787, sample-weight estimate=104.0417638705416 ms.
  - self (idle) (): n=722, sample-weight estimate=95.44873381770145 ms.
  - self getBoundingClientRect (): n=405, sample-weight estimate=53.54118725231176 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=204, sample-weight estimate=26.96889431968296 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=176, sample-weight estimate=23.26728137384412 ms.
  - self mark (): n=95, sample-weight estimate=12.55904392338177 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=95, sample-weight estimate=12.55904392338177 ms.
- GC collector MinorGC PID 272546: n=1, duration median/p90=2.325/2.325 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 272546: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 272546: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 272546: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 272546: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 272546: n=1, median/p90=2.196/2.196 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 272546: n=5, median/p90=0.707/1.07 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.111/0.111 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=2, median/p90=0.123/0.132 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 272546: n=1, median/p90=0.041/0.041 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 272546: n=1, median/p90=2.169/2.169 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 272546: n=1, median/p90=0.024/0.024 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 272546: n=1, median/p90=0.023/0.023 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 272546: n=2, median/p90=0.004/1.047 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 272546: n=1, median/p90=1.511/1.511 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 272546: n=1, median/p90=0.014/0.014 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 272546: n=1, median/p90=0.162/0.162 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 272546: n=1, median/p90=0.177/0.177 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 272546: n=1, median/p90=0.174/0.174 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.141/0.141 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=1, median/p90=0.149/0.149 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-4 (2265375482205–2265376281421 µs)

- V8 profile PID 272546, sampled TID 272546, profile 0x1: n=6122, sample-weight estimate=unavailable ms.
  - self (idle) (): n=859, sample-weight estimate=112.14089251878472 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=818, sample-weight estimate=106.7884168572362 ms.
  - self (program) (): n=809, sample-weight estimate=105.61348317543288 ms.
  - self getBoundingClientRect (): n=422, sample-weight estimate=55.091334857889585 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=207, sample-weight estimate=27.023474681476642 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=170, sample-weight estimate=22.19319176739628 ms.
  - self mark (): n=91, sample-weight estimate=11.87988500490036 ms.
  - self mark (): n=90, sample-weight estimate=11.749336818033322 ms.
- GC collector MinorGC PID 272546: n=1, duration median/p90=2.804/2.804 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 272546: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 272546: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 272546: n=1, median/p90=0.011/0.011 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 272546: n=1, median/p90=2.667/2.667 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 272546: n=5, median/p90=0.492/1.117 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.117/0.117 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=2, median/p90=0.249/0.265 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 272546: n=1, median/p90=0.048/0.048 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 272546: n=1, median/p90=2.641/2.641 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 272546: n=1, median/p90=0.021/0.021 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 272546: n=1, median/p90=0.022/0.022 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 272546: n=1, median/p90=1.132/1.132 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 272546: n=1, median/p90=1.83/1.83 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 272546: n=1, median/p90=0.016/0.016 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 272546: n=1, median/p90=0.192/0.192 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 272546: n=1, median/p90=0.222/0.222 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 272546: n=1, median/p90=0.326/0.326 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.132/0.132 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).

#### sample-5 (2265376281502–2265377083070 µs)

- V8 profile PID 272546, sampled TID 272546, profile 0x1: n=6165, sample-weight estimate=unavailable ms.
  - self (idle) (): n=965, sample-weight estimate=125.4684703974047 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=853, sample-weight estimate=110.90632668288725 ms.
  - self (program) (): n=783, sample-weight estimate=101.80498686131386 ms.
  - self getBoundingClientRect (): n=406, sample-weight estimate=52.78777096512571 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=187, sample-weight estimate=24.313579237631792 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=176, sample-weight estimate=22.883368694241685 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=94, sample-weight estimate=12.22179918896999 ms.
  - self mark (): n=93, sample-weight estimate=12.0917800486618 ms.
- GC collector MinorGC PID 272546: n=1, duration median/p90=1.97/1.97 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 272546: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 272546: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 272546: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 272546: n=1, median/p90=1.826/1.826 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 272546: n=2, median/p90=0.751/0.889 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=1, median/p90=0.202/0.202 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 272546: n=1, median/p90=0.036/0.036 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 272546: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 272546: n=1, median/p90=1.8/1.8 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 272546: n=1, median/p90=0.024/0.024 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 272546: n=1, median/p90=0.02/0.02 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 272546: n=2, median/p90=0.096/0.761 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 272546: n=1, median/p90=1.086/1.086 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 272546: n=1, median/p90=0.015/0.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 272546: n=1, median/p90=0.147/0.147 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 272546: n=1, median/p90=0.227/0.227 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 272546: n=1, median/p90=0.238/0.238 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 272546: n=1, median/p90=0.205/0.205 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 272546: n=1, median/p90=0.215/0.215 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 272546: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

### firefox 162.0.1 — tree-expand-collapse-2026-12-28T01-58-32-880Z-272598.isolation.json

#### sample-1 (7352.953974625–8166.336672625 ms)

- Parent Process / GeckoMain (PID 272616, TID 272616): n=770, sample-interval estimate=770 ms.
  - self 0x7fad070a4252: n=745, sample-interval estimate=745 ms.
  - self 0x7fad07175015: n=3, sample-interval estimate=3 ms.
  - self 0x7facf7e7dce6: n=2, sample-interval estimate=2 ms.
  - self 0x7fad0717500b: n=2, sample-interval estimate=2 ms.
  - self 0x7facf3be36ad: n=1, sample-interval estimate=1 ms.
  - self 0x7facf6a460f0: n=1, sample-interval estimate=1 ms.
  - self 0x7facf7e7bba3: n=1, sample-interval estimate=1 ms.
  - self 0x7facf7e7bbb4: n=1, sample-interval estimate=1 ms.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Parent Process / Renderer (PID 272616, TID 272671): n=770, sample-interval estimate=770 ms.
  - self 0x7fad070a4250: n=575, sample-interval estimate=575 ms.
  - self 0x7fad07098420: n=26, sample-interval estimate=26 ms.
  - self 0x7facfadd9b57: n=17, sample-interval estimate=17 ms.
  - self 0x7fad0709a859: n=11, sample-interval estimate=11 ms.
  - self 0x7facfadd9bb9: n=6, sample-interval estimate=6 ms.
  - self 0x7fad07175003: n=5, sample-interval estimate=5 ms.
  - self 0x7facfabb584d: n=4, sample-interval estimate=4 ms.
  - self 0x7facfabdea01: n=4, sample-interval estimate=4 ms.
- Parent Process / Compositor (PID 272616, TID 272687): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=750, sample-interval estimate=750 ms.
  - self 0x7fad0711d7cd: n=7, sample-interval estimate=7 ms.
  - self 0x7fad070a4252: n=4, sample-interval estimate=4 ms.
  - self 0x7fad070984a7: n=2, sample-interval estimate=2 ms.
  - self 0x7fad07739c67: n=2, sample-interval estimate=2 ms.
  - self 0x7facf3be1065: n=1, sample-interval estimate=1 ms.
  - self 0x7facf41696f0: n=1, sample-interval estimate=1 ms.
  - self 0x7facf417cc10: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272616, TID 272688): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=771, sample-interval estimate=771 ms.
- Parent Process / DOM Worker (PID 272616, TID 272777): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=771, sample-interval estimate=771 ms.
- Parent Process / DOM Worker (PID 272616, TID 272792): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=769, sample-interval estimate=769 ms.
  - self 0x7facf7ea8fcd: n=1, sample-interval estimate=1 ms.
  - self 0x7fad0711b72b: n=1, sample-interval estimate=1 ms.
  - GC marker CC [GC / CC, phase=interval-end]: n=2.
  - GC marker CC [GC / CC, phase=interval-start]: n=2.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=2.
- WebExtensions / GeckoMain (PID 272696, TID 272696): n=806, sample-interval estimate=806 ms.
  - self 0x7f1268ca4252: n=806, sample-interval estimate=806 ms.
- Web Content / GeckoMain (PID 272739, TID 272739): n=790, sample-interval estimate=790 ms.
  - self 0x7f1268ca4252: n=107, sample-interval estimate=107 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[529]: n=56, sample-interval estimate=56 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[529]: n=25, sample-interval estimate=25 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[529]: n=24, sample-interval estimate=24 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[529]: n=19, sample-interval estimate=19 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[529]: n=12, sample-interval estimate=12 ms.
  - self 0x7f125a8a8fcd: n=11, sample-interval estimate=11 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[529]: n=11, sample-interval estimate=11 ms.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=9.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=5.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=4.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=3.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMajor [GC / CC, phase=interval-overlap]: n=1.
- Utility Process / GeckoMain (PID 272795, TID 272795): n=805, sample-interval estimate=805 ms.
  - self 0x7f1268ca4252: n=805, sample-interval estimate=805 ms.

#### sample-2 (8166.402158625–8979.796271625 ms)

- Parent Process / GeckoMain (PID 272616, TID 272616): n=774, sample-interval estimate=774 ms.
  - self 0x7fad070a4252: n=764, sample-interval estimate=764 ms.
  - self 0x7facfdf8c6d5: n=9, sample-interval estimate=9 ms.
  - self 0x7facf6a1acc0: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 272616, TID 272671): n=774, sample-interval estimate=774 ms.
  - self 0x7fad070a4250: n=552, sample-interval estimate=552 ms.
  - self 0x7fad07098420: n=47, sample-interval estimate=47 ms.
  - self 0x7fad070a4252: n=25, sample-interval estimate=25 ms.
  - self 0x7facfadd9b57: n=9, sample-interval estimate=9 ms.
  - self 0x557f3d797390: n=7, sample-interval estimate=7 ms.
  - self 0x7facfabdea01: n=7, sample-interval estimate=7 ms.
  - self 0x7facfabb57b4: n=4, sample-interval estimate=4 ms.
  - self 0x7facfabe91f6: n=4, sample-interval estimate=4 ms.
- Parent Process / Compositor (PID 272616, TID 272687): n=774, sample-interval estimate=774 ms.
  - self 0x7fad070a4250: n=736, sample-interval estimate=736 ms.
  - self 0x7fad0711d7cd: n=15, sample-interval estimate=15 ms.
  - self 0x7fad070a4252: n=8, sample-interval estimate=8 ms.
  - self 0x7facf76f2fdb: n=2, sample-interval estimate=2 ms.
  - self 0x557f3d79327f: n=1, sample-interval estimate=1 ms.
  - self 0x7facf3b3203a: n=1, sample-interval estimate=1 ms.
  - self 0x7facf3c259a4: n=1, sample-interval estimate=1 ms.
  - self 0x7facf41ad507: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272616, TID 272688): n=774, sample-interval estimate=774 ms.
  - self 0x7fad070a4250: n=774, sample-interval estimate=774 ms.
- Parent Process / DOM Worker (PID 272616, TID 272777): n=774, sample-interval estimate=774 ms.
  - self 0x7fad070a4250: n=774, sample-interval estimate=774 ms.
- Parent Process / DOM Worker (PID 272616, TID 272792): n=774, sample-interval estimate=774 ms.
  - self 0x7fad070a4250: n=774, sample-interval estimate=774 ms.
- WebExtensions / GeckoMain (PID 272696, TID 272696): n=804, sample-interval estimate=804 ms.
  - self 0x7f1268ca4252: n=804, sample-interval estimate=804 ms.
- Web Content / GeckoMain (PID 272739, TID 272739): n=777, sample-interval estimate=777 ms.
  - self 0x7f1268ca4252: n=128, sample-interval estimate=128 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[529]: n=63, sample-interval estimate=63 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[529]: n=29, sample-interval estimate=29 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[529]: n=19, sample-interval estimate=19 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[529]: n=18, sample-interval estimate=18 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[529]: n=17, sample-interval estimate=17 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[529]: n=15, sample-interval estimate=15 ms.
  - self 0x7f125a6959ba: n=9, sample-interval estimate=9 ms.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=7.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=6.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=4.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=3.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-overlap]: n=1.
- Utility Process / GeckoMain (PID 272795, TID 272795): n=812, sample-interval estimate=812 ms.
  - self 0x7f1268ca4252: n=812, sample-interval estimate=812 ms.

#### sample-3 (8979.841237625–9779.731911625 ms)

- Parent Process / GeckoMain (PID 272616, TID 272616): n=785, sample-interval estimate=785 ms.
  - self 0x7fad070a4252: n=782, sample-interval estimate=782 ms.
  - self 0x7facfcb000dc: n=1, sample-interval estimate=1 ms.
  - self 0x7fad0709eece: n=1, sample-interval estimate=1 ms.
  - self 0x7fad07739c67: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 272616, TID 272671): n=785, sample-interval estimate=785 ms.
  - self 0x7fad070a4250: n=559, sample-interval estimate=559 ms.
  - self 0x7fad0711d7cd: n=28, sample-interval estimate=28 ms.
  - self 0x7fad07739c67: n=26, sample-interval estimate=26 ms.
  - self 0x7facfadd9b57: n=13, sample-interval estimate=13 ms.
  - self 0x7fad0709a859: n=13, sample-interval estimate=13 ms.
  - self 0x7facfabb5923: n=7, sample-interval estimate=7 ms.
  - self 0x7facfabdea01: n=6, sample-interval estimate=6 ms.
  - self 0x7facfabb5838: n=5, sample-interval estimate=5 ms.
- Parent Process / Compositor (PID 272616, TID 272687): n=784, sample-interval estimate=784 ms.
  - self 0x7fad070a4250: n=757, sample-interval estimate=757 ms.
  - self 0x7fad0711d7cd: n=13, sample-interval estimate=13 ms.
  - self 0x7fad070a4252: n=5, sample-interval estimate=5 ms.
  - self 0x7facf3689d74: n=1, sample-interval estimate=1 ms.
  - self 0x7facf3b58b64: n=1, sample-interval estimate=1 ms.
  - self 0x7facf8f17006: n=1, sample-interval estimate=1 ms.
  - self 0x7fad07045ede: n=1, sample-interval estimate=1 ms.
  - self 0x7fad07098420: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272616, TID 272688): n=784, sample-interval estimate=784 ms.
  - self 0x7fad070a4250: n=784, sample-interval estimate=784 ms.
- Parent Process / DOM Worker (PID 272616, TID 272777): n=784, sample-interval estimate=784 ms.
  - self 0x7fad070a4250: n=784, sample-interval estimate=784 ms.
- Parent Process / DOM Worker (PID 272616, TID 272792): n=784, sample-interval estimate=784 ms.
  - self 0x7fad070a4250: n=784, sample-interval estimate=784 ms.
- WebExtensions / GeckoMain (PID 272696, TID 272696): n=790, sample-interval estimate=790 ms.
  - self 0x7f1268ca4252: n=790, sample-interval estimate=790 ms.
- Web Content / GeckoMain (PID 272739, TID 272739): n=786, sample-interval estimate=786 ms.
  - self 0x7f1268ca4252: n=149, sample-interval estimate=149 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[529]: n=56, sample-interval estimate=56 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[529]: n=27, sample-interval estimate=27 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[529]: n=21, sample-interval estimate=21 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[529]: n=16, sample-interval estimate=16 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[529]: n=12, sample-interval estimate=12 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[529]: n=10, sample-interval estimate=10 ms.
  - self 0x7f12693ba769: n=9, sample-interval estimate=9 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
- Utility Process / GeckoMain (PID 272795, TID 272795): n=798, sample-interval estimate=798 ms.
  - self 0x7f1268ca4252: n=798, sample-interval estimate=798 ms.

#### sample-4 (9779.774696625–10579.542139625 ms)

- Parent Process / GeckoMain (PID 272616, TID 272616): n=770, sample-interval estimate=770 ms.
  - self 0x7fad070a4252: n=741, sample-interval estimate=741 ms.
  - self 0x7facf3bc3e85: n=15, sample-interval estimate=15 ms.
  - self 0x7facfdf38c30: n=12, sample-interval estimate=12 ms.
  - self 0x7facfdf90072: n=1, sample-interval estimate=1 ms.
  - self 0x7fad07739c67: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 272616, TID 272671): n=770, sample-interval estimate=770 ms.
  - self 0x7fad070a4250: n=607, sample-interval estimate=607 ms.
  - self 0x7facfabb57f1: n=25, sample-interval estimate=25 ms.
  - self 0x7facfadd9b57: n=12, sample-interval estimate=12 ms.
  - self 0x7facfabdea01: n=8, sample-interval estimate=8 ms.
  - self 0x7facfadd9bb9: n=7, sample-interval estimate=7 ms.
  - self 0x7facfabb57ec: n=4, sample-interval estimate=4 ms.
  - self 0x7facfadbe26d: n=4, sample-interval estimate=4 ms.
  - self 0x7facfabb57a2: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 272616, TID 272687): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=729, sample-interval estimate=729 ms.
  - self 0x7fad070a4252: n=23, sample-interval estimate=23 ms.
  - self 0x7fad0711d7cd: n=12, sample-interval estimate=12 ms.
  - self 0x557f3d793245: n=1, sample-interval estimate=1 ms.
  - self 0x7facf3c3728b: n=1, sample-interval estimate=1 ms.
  - self 0x7facf419c0dc: n=1, sample-interval estimate=1 ms.
  - self 0x7facfa4a8654: n=1, sample-interval estimate=1 ms.
  - self 0x7fad0709841e: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272616, TID 272688): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=771, sample-interval estimate=771 ms.
- Parent Process / DOM Worker (PID 272616, TID 272777): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=771, sample-interval estimate=771 ms.
- Parent Process / DOM Worker (PID 272616, TID 272792): n=771, sample-interval estimate=771 ms.
  - self 0x7fad070a4250: n=771, sample-interval estimate=771 ms.
- WebExtensions / GeckoMain (PID 272696, TID 272696): n=792, sample-interval estimate=792 ms.
  - self 0x7f1268ca4252: n=792, sample-interval estimate=792 ms.
- Web Content / GeckoMain (PID 272739, TID 272739): n=772, sample-interval estimate=772 ms.
  - self 0x7f1268ca4252: n=147, sample-interval estimate=147 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[529]: n=47, sample-interval estimate=47 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[529]: n=40, sample-interval estimate=40 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[529]: n=17, sample-interval estimate=17 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[529]: n=16, sample-interval estimate=16 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[529]: n=13, sample-interval estimate=13 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[529]: n=12, sample-interval estimate=12 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[529]: n=10, sample-interval estimate=10 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 272795, TID 272795): n=789, sample-interval estimate=789 ms.
  - self 0x7f1268ca4252: n=789, sample-interval estimate=789 ms.

#### sample-5 (10579.585886625–11379.362692625 ms)

- Parent Process / GeckoMain (PID 272616, TID 272616): n=761, sample-interval estimate=761 ms.
  - self 0x7fad070a4252: n=758, sample-interval estimate=758 ms.
  - self 0x7facf6a460f0: n=1, sample-interval estimate=1 ms.
  - self 0x7facfc410190: n=1, sample-interval estimate=1 ms.
  - self 0x7facfdf38c30: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 272616, TID 272671): n=761, sample-interval estimate=761 ms.
  - self 0x7fad070a4250: n=605, sample-interval estimate=605 ms.
  - self 0x7facfadd9b57: n=13, sample-interval estimate=13 ms.
  - self 0x7facfabdea01: n=7, sample-interval estimate=7 ms.
  - self 0x7facfabb58d8: n=6, sample-interval estimate=6 ms.
  - self 0x7facfabb57fa: n=5, sample-interval estimate=5 ms.
  - self 0x7fad07175003: n=5, sample-interval estimate=5 ms.
  - self 0x7facfadd9bb9: n=4, sample-interval estimate=4 ms.
  - self 0x7facfabb57c8: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 272616, TID 272687): n=761, sample-interval estimate=761 ms.
  - self 0x7fad070a4250: n=731, sample-interval estimate=731 ms.
  - self 0x7fad070a4252: n=18, sample-interval estimate=18 ms.
  - self 0x7facf4133152: n=4, sample-interval estimate=4 ms.
  - self 0x7fad0711d7cd: n=2, sample-interval estimate=2 ms.
  - self 0x557f3d792b46: n=1, sample-interval estimate=1 ms.
  - self 0x557f3d79ac25: n=1, sample-interval estimate=1 ms.
  - self 0x7facf383d553: n=1, sample-interval estimate=1 ms.
  - self 0x7facf3af5ac0: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272616, TID 272688): n=761, sample-interval estimate=761 ms.
  - self 0x7fad070a4250: n=761, sample-interval estimate=761 ms.
- Parent Process / DOM Worker (PID 272616, TID 272777): n=761, sample-interval estimate=761 ms.
  - self 0x7fad070a4250: n=761, sample-interval estimate=761 ms.
- Parent Process / DOM Worker (PID 272616, TID 272792): n=761, sample-interval estimate=761 ms.
  - self 0x7fad070a4250: n=761, sample-interval estimate=761 ms.
- WebExtensions / GeckoMain (PID 272696, TID 272696): n=789, sample-interval estimate=789 ms.
  - self 0x7f1268ca4252: n=776, sample-interval estimate=776 ms.
  - self 0x5567e97aac59: n=1, sample-interval estimate=1 ms.
  - self 0x7f1256549457: n=1, sample-interval estimate=1 ms.
  - self 0x7f125a0a1500: n=1, sample-interval estimate=1 ms.
  - self 0x7f125a8d73dd: n=1, sample-interval estimate=1 ms.
  - self 0x7f125a8d74e2: n=1, sample-interval estimate=1 ms.
  - self 0x7f125a8df5db: n=1, sample-interval estimate=1 ms.
  - self 0x7f125a8dfa2d: n=1, sample-interval estimate=1 ms.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=4.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Web Content / GeckoMain (PID 272739, TID 272739): n=780, sample-interval estimate=780 ms.
  - self 0x7f1268ca4252: n=131, sample-interval estimate=131 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[529]: n=69, sample-interval estimate=69 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[529]: n=29, sample-interval estimate=29 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[529]: n=22, sample-interval estimate=22 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[529]: n=21, sample-interval estimate=21 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[529]: n=16, sample-interval estimate=16 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[529]: n=12, sample-interval estimate=12 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[529]: n=12, sample-interval estimate=12 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 272795, TID 272795): n=788, sample-interval estimate=788 ms.
  - self 0x7f1268ca4252: n=788, sample-interval estimate=788 ms.

### firefox 162.0.1 — tree-expand-collapse-2026-12-28T01-58-47-153Z-272837.isolation.json

#### sample-1 (7494.94482421875–8334.90336721875 ms)

- Parent Process / GeckoMain (PID 272855, TID 272855): n=789, sample-interval estimate=789 ms.
  - self 0x7f94cd2a4252: n=755, sample-interval estimate=755 ms.
  - self 0x7f94c275930c: n=9, sample-interval estimate=9 ms.
  - self 0x7f94cd3750e4: n=3, sample-interval estimate=3 ms.
  - self 0x7f94be27dce6: n=2, sample-interval estimate=2 ms.
  - self 0x7f94cd37500b: n=2, sample-interval estimate=2 ms.
  - self 0x7f94b9ef24a0: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be1b1f4a: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be27b874: n=1, sample-interval estimate=1 ms.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Parent Process / Renderer (PID 272855, TID 272909): n=789, sample-interval estimate=789 ms.
  - self 0x7f94cd2a4250: n=642, sample-interval estimate=642 ms.
  - self 0x7f94c11d9b57: n=10, sample-interval estimate=10 ms.
  - self 0x7f94c0fdea01: n=4, sample-interval estimate=4 ms.
  - self 0x7f94c11be26d: n=4, sample-interval estimate=4 ms.
  - self 0x7f94cd374ff9: n=4, sample-interval estimate=4 ms.
  - self 0x7f94c0fb57fa: n=3, sample-interval estimate=3 ms.
  - self 0x7f94c0fb5826: n=3, sample-interval estimate=3 ms.
  - self 0x7f94c0fb5852: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 272855, TID 272925): n=789, sample-interval estimate=789 ms.
  - self 0x7f94cd2a4250: n=764, sample-interval estimate=764 ms.
  - self 0x7f94cd2a4252: n=18, sample-interval estimate=18 ms.
  - self 0x7f94cd31d7cd: n=3, sample-interval estimate=3 ms.
  - self 0x7f94b99cc280: n=1, sample-interval estimate=1 ms.
  - self 0x7f94b9fd8590: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd2a083c: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd375147: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272855, TID 272926): n=789, sample-interval estimate=789 ms.
  - self 0x7f94cd2a4250: n=789, sample-interval estimate=789 ms.
- Parent Process / DOM Worker (PID 272855, TID 273023): n=789, sample-interval estimate=789 ms.
  - self 0x7f94cd2a4250: n=789, sample-interval estimate=789 ms.
- Parent Process / DOM Worker (PID 272855, TID 273037): n=789, sample-interval estimate=789 ms.
  - self 0x7f94cd2a4250: n=786, sample-interval estimate=786 ms.
  - self 0x7f94be314e0e: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be318bdb: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd2a4252: n=1, sample-interval estimate=1 ms.
  - GC marker CC [GC / CC, phase=interval-end]: n=2.
  - GC marker CC [GC / CC, phase=interval-start]: n=2.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=2.
- WebExtensions / GeckoMain (PID 272934, TID 272934): n=826, sample-interval estimate=826 ms.
  - self 0x7f2ea3aa4252: n=826, sample-interval estimate=826 ms.
- Web Content / GeckoMain (PID 272982, TID 272982): n=807, sample-interval estimate=807 ms.
  - self 0x7f2ea3aa4252: n=107, sample-interval estimate=107 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[421]: n=61, sample-interval estimate=61 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[421]: n=33, sample-interval estimate=33 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[421]: n=22, sample-interval estimate=22 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[421]: n=21, sample-interval estimate=21 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[421]: n=16, sample-interval estimate=16 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[421]: n=12, sample-interval estimate=12 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[421]: n=11, sample-interval estimate=11 ms.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=12.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=8.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=6.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=5.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-overlap]: n=1.
- Utility Process / GeckoMain (PID 273040, TID 273040): n=826, sample-interval estimate=826 ms.
  - self 0x7f2ea3aa4252: n=826, sample-interval estimate=826 ms.

#### sample-2 (8334.966631218751–9189.43553821875 ms)

- Parent Process / GeckoMain (PID 272855, TID 272855): n=803, sample-interval estimate=803 ms.
  - self 0x7f94cd2a4252: n=745, sample-interval estimate=745 ms.
  - self 0x7f94c2eeb66b: n=40, sample-interval estimate=40 ms.
  - self 0x7f94cd2a08de: n=16, sample-interval estimate=16 ms.
  - self 0x7f94b9f2481f: n=1, sample-interval estimate=1 ms.
  - self 0x7f94ba06b322: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 272855, TID 272909): n=803, sample-interval estimate=803 ms.
  - self 0x7f94cd2a4250: n=642, sample-interval estimate=642 ms.
  - self 0x7f94c11d9b57: n=13, sample-interval estimate=13 ms.
  - self 0x7f94c0fb5928: n=11, sample-interval estimate=11 ms.
  - self 0x7f94c0fdea01: n=5, sample-interval estimate=5 ms.
  - self 0x7f94c0fb57ec: n=4, sample-interval estimate=4 ms.
  - self 0x7f94c11d9bb9: n=4, sample-interval estimate=4 ms.
  - self 0x7f94cd375003: n=4, sample-interval estimate=4 ms.
  - self 0x7f94c0fb57b4: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 272855, TID 272925): n=803, sample-interval estimate=803 ms.
  - self 0x7f94cd2a4250: n=787, sample-interval estimate=787 ms.
  - self 0x7f94ba5564f6: n=6, sample-interval estimate=6 ms.
  - self 0x7f94cd2a4252: n=5, sample-interval estimate=5 ms.
  - self 0x7f94ba03739a: n=1, sample-interval estimate=1 ms.
  - self 0x7f94ba5a1b90: n=1, sample-interval estimate=1 ms.
  - self 0x7f94c0c44813: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd29e59e: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd31d7cd: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272855, TID 272926): n=803, sample-interval estimate=803 ms.
  - self 0x7f94cd2a4250: n=803, sample-interval estimate=803 ms.
- Parent Process / DOM Worker (PID 272855, TID 273023): n=803, sample-interval estimate=803 ms.
  - self 0x7f94cd2a4250: n=803, sample-interval estimate=803 ms.
- Parent Process / DOM Worker (PID 272855, TID 273037): n=803, sample-interval estimate=803 ms.
  - self 0x7f94cd2a4250: n=803, sample-interval estimate=803 ms.
- WebExtensions / GeckoMain (PID 272934, TID 272934): n=845, sample-interval estimate=845 ms.
  - self 0x7f2ea3aa4252: n=845, sample-interval estimate=845 ms.
- Web Content / GeckoMain (PID 272982, TID 272982): n=819, sample-interval estimate=819 ms.
  - self 0x7f2ea3aa4252: n=73, sample-interval estimate=73 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[421]: n=53, sample-interval estimate=53 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[421]: n=33, sample-interval estimate=33 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[421]: n=22, sample-interval estimate=22 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[421]: n=21, sample-interval estimate=21 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[421]: n=18, sample-interval estimate=18 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[421]: n=9, sample-interval estimate=9 ms.
  - self prepareDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:585:21)[421]: n=8, sample-interval estimate=8 ms.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=16.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=10.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=9.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=7.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=3.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273040, TID 273040): n=846, sample-interval estimate=846 ms.
  - self 0x7f2ea3aa4252: n=846, sample-interval estimate=846 ms.

#### sample-3 (9189.50733521875–9989.33393621875 ms)

- Parent Process / GeckoMain (PID 272855, TID 272855): n=778, sample-interval estimate=778 ms.
  - self 0x7f94cd2a4252: n=765, sample-interval estimate=765 ms.
  - self 0x55f20d01f6bf: n=9, sample-interval estimate=9 ms.
  - self 0x7f94c438f0f2: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd29841e: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd29eed7: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cda9cc67: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 272855, TID 272909): n=778, sample-interval estimate=778 ms.
  - self 0x7f94cd2a4250: n=597, sample-interval estimate=597 ms.
  - self 0x7f94cd29a859: n=25, sample-interval estimate=25 ms.
  - self 0x7f94c11d9b57: n=22, sample-interval estimate=22 ms.
  - self 0x7f94c0fb58d8: n=5, sample-interval estimate=5 ms.
  - self 0x7f94c0fb5928: n=5, sample-interval estimate=5 ms.
  - self 0x7f94c0fc45c5: n=5, sample-interval estimate=5 ms.
  - self 0x7f94c0fdea01: n=5, sample-interval estimate=5 ms.
  - self 0x7f94c11be26d: n=5, sample-interval estimate=5 ms.
- Parent Process / Compositor (PID 272855, TID 272925): n=778, sample-interval estimate=778 ms.
  - self 0x7f94cd2a4250: n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4252: n=5, sample-interval estimate=5 ms.
  - self 0x7f94cd31d7cd: n=4, sample-interval estimate=4 ms.
  - self 0x7f94b9fe0e13: n=1, sample-interval estimate=1 ms.
  - self 0x7f94ba02aed7: n=1, sample-interval estimate=1 ms.
  - self 0x7f94c0c5de70: n=1, sample-interval estimate=1 ms.
  - self 0x7f94c0c84ea0: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd29841e: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272855, TID 272926): n=778, sample-interval estimate=778 ms.
  - self 0x7f94cd2a4250: n=778, sample-interval estimate=778 ms.
- Parent Process / DOM Worker (PID 272855, TID 273023): n=778, sample-interval estimate=778 ms.
  - self 0x7f94cd2a4250: n=778, sample-interval estimate=778 ms.
- Parent Process / DOM Worker (PID 272855, TID 273037): n=778, sample-interval estimate=778 ms.
  - self 0x7f94cd2a4250: n=778, sample-interval estimate=778 ms.
- WebExtensions / GeckoMain (PID 272934, TID 272934): n=794, sample-interval estimate=794 ms.
  - self 0x7f2ea3aa4252: n=794, sample-interval estimate=794 ms.
- Web Content / GeckoMain (PID 272982, TID 272982): n=788, sample-interval estimate=788 ms.
  - self 0x7f2ea3aa4252: n=165, sample-interval estimate=165 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[421]: n=69, sample-interval estimate=69 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[421]: n=32, sample-interval estimate=32 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[421]: n=21, sample-interval estimate=21 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[421]: n=15, sample-interval estimate=15 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[421]: n=14, sample-interval estimate=14 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[421]: n=13, sample-interval estimate=13 ms.
  - self 0x7f2e95d76509: n=7, sample-interval estimate=7 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Utility Process / GeckoMain (PID 273040, TID 273040): n=797, sample-interval estimate=797 ms.
  - self 0x7f2ea3aa4252: n=797, sample-interval estimate=797 ms.

#### sample-4 (9989.37998521875–10789.14982521875 ms)

- Parent Process / GeckoMain (PID 272855, TID 272855): n=771, sample-interval estimate=771 ms.
  - self 0x7f94cd2a4252: n=771, sample-interval estimate=771 ms.
- Parent Process / Renderer (PID 272855, TID 272909): n=771, sample-interval estimate=771 ms.
  - self 0x7f94cd2a4250: n=572, sample-interval estimate=572 ms.
  - self 0x7f94ba9ef45c: n=25, sample-interval estimate=25 ms.
  - self 0x7f94cda9cc67: n=15, sample-interval estimate=15 ms.
  - self 0x7f94c11d9b57: n=14, sample-interval estimate=14 ms.
  - self 0x7f94c0fb58d8: n=6, sample-interval estimate=6 ms.
  - self 0x7f94c0fdea01: n=6, sample-interval estimate=6 ms.
  - self 0x7f94c0fb5885: n=5, sample-interval estimate=5 ms.
  - self 0x7f94c0fb5826: n=4, sample-interval estimate=4 ms.
- Parent Process / Compositor (PID 272855, TID 272925): n=770, sample-interval estimate=770 ms.
  - self 0x7f94cd2a4250: n=746, sample-interval estimate=746 ms.
  - self 0x7f94cd2a4252: n=20, sample-interval estimate=20 ms.
  - self 0x7f94ba9f00a4: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd2e7dcb: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd31d7cd: n=1, sample-interval estimate=1 ms.
  - self 0x7f94cd374e5d: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272855, TID 272926): n=770, sample-interval estimate=770 ms.
  - self 0x7f94cd2a4250: n=770, sample-interval estimate=770 ms.
- Parent Process / DOM Worker (PID 272855, TID 273023): n=770, sample-interval estimate=770 ms.
  - self 0x7f94cd2a4250: n=770, sample-interval estimate=770 ms.
- Parent Process / DOM Worker (PID 272855, TID 273037): n=770, sample-interval estimate=770 ms.
  - self 0x7f94cd2a4250: n=770, sample-interval estimate=770 ms.
- WebExtensions / GeckoMain (PID 272934, TID 272934): n=785, sample-interval estimate=785 ms.
  - self 0x7f2ea3aa4252: n=736, sample-interval estimate=736 ms.
  - self 0x7f2ea3a9a859: n=18, sample-interval estimate=18 ms.
  - self 0x7f2e9a2ff3eb: n=17, sample-interval estimate=17 ms.
  - self 0x55ab9354ecb6: n=1, sample-interval estimate=1 ms.
  - self 0x7f2e913491d3: n=1, sample-interval estimate=1 ms.
  - self 0x7f2e91349c92: n=1, sample-interval estimate=1 ms.
  - self 0x7f2e9136c6c1: n=1, sample-interval estimate=1 ms.
  - self 0x7f2e913a9ec5: n=1, sample-interval estimate=1 ms.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=4.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Web Content / GeckoMain (PID 272982, TID 272982): n=784, sample-interval estimate=784 ms.
  - self 0x7f2ea3aa4252: n=165, sample-interval estimate=165 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[421]: n=57, sample-interval estimate=57 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[421]: n=35, sample-interval estimate=35 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[421]: n=21, sample-interval estimate=21 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[421]: n=19, sample-interval estimate=19 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[421]: n=16, sample-interval estimate=16 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[421]: n=11, sample-interval estimate=11 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[421]: n=9, sample-interval estimate=9 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Utility Process / GeckoMain (PID 273040, TID 273040): n=797, sample-interval estimate=797 ms.
  - self 0x7f2ea3aa4252: n=797, sample-interval estimate=797 ms.

#### sample-5 (10789.19663521875–11588.76655121875 ms)

- Parent Process / GeckoMain (PID 272855, TID 272855): n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4252: n=749, sample-interval estimate=749 ms.
  - self 0x7f94b9f544e5: n=1, sample-interval estimate=1 ms.
  - self 0x7f94ba1edde4: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be2d6b25: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be2d988b: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be2de5b5: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be2eefd5: n=1, sample-interval estimate=1 ms.
  - self 0x7f94be31363a: n=1, sample-interval estimate=1 ms.
  - GC marker GCMajor [GC / CC, phase=interval-overlap]: n=1.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCSlice [GC / CC, phase=interval-overlap]: n=1.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=1.
  - GC marker Parallel marking ran [GC / CC, phase=interval-overlap]: n=1.
- Parent Process / Renderer (PID 272855, TID 272909): n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4250: n=555, sample-interval estimate=555 ms.
  - self 0x7f94cd298420: n=26, sample-interval estimate=26 ms.
  - self 0x7f94cd2984a7: n=26, sample-interval estimate=26 ms.
  - self 0x7f94c11d9b57: n=12, sample-interval estimate=12 ms.
  - self 0x7f94c0fdea01: n=6, sample-interval estimate=6 ms.
  - self 0x7f94c11d9bb9: n=6, sample-interval estimate=6 ms.
  - self 0x7f94c0fc45c5: n=4, sample-interval estimate=4 ms.
  - self 0x7f94c0fb57a2: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 272855, TID 272925): n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4250: n=711, sample-interval estimate=711 ms.
  - self 0x7f94cd2a4252: n=16, sample-interval estimate=16 ms.
  - self 0x7f94cd2984a7: n=11, sample-interval estimate=11 ms.
  - self 0x7f94ba59bfaa: n=6, sample-interval estimate=6 ms.
  - self 0x7f94cd31d7cd: n=6, sample-interval estimate=6 ms.
  - self 0x7f94cd298420: n=2, sample-interval estimate=2 ms.
  - self 0x55f20d01f676: n=1, sample-interval estimate=1 ms.
  - self 0x7f94b98e3560: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 272855, TID 272926): n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 272855, TID 273023): n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 272855, TID 273037): n=760, sample-interval estimate=760 ms.
  - self 0x7f94cd2a4250: n=760, sample-interval estimate=760 ms.
- WebExtensions / GeckoMain (PID 272934, TID 272934): n=796, sample-interval estimate=796 ms.
  - self 0x7f2ea3aa4252: n=796, sample-interval estimate=796 ms.
- Web Content / GeckoMain (PID 272982, TID 272982): n=782, sample-interval estimate=782 ms.
  - self 0x7f2ea3aa4252: n=155, sample-interval estimate=155 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[421]: n=69, sample-interval estimate=69 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[421]: n=26, sample-interval estimate=26 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[421]: n=17, sample-interval estimate=17 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[421]: n=15, sample-interval estimate=15 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[421]: n=14, sample-interval estimate=14 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[421]: n=13, sample-interval estimate=13 ms.
  - self 0x7f2e954959ba: n=6, sample-interval estimate=6 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273040, TID 273040): n=789, sample-interval estimate=789 ms.
  - self 0x7f2ea3aa4252: n=789, sample-interval estimate=789 ms.

### chromium 159.0.8154.112 — tree-expand-collapse-2026-12-28T01-59-01-730Z.isolation.json

#### sample-1 (2265415003154–2265415804104 µs)

- V8 profile PID 273219, sampled TID 273219, profile 0x1: n=6093, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=893, sample-weight estimate=117.38853602494667 ms.
  - self (program) (): n=803, sample-weight estimate=105.55766453307075 ms.
  - self (idle) (): n=751, sample-weight estimate=98.72204989332022 ms.
  - self getBoundingClientRect (): n=427, sample-weight estimate=56.13091252256689 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=176, sample-weight estimate=23.13592647300181 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=175, sample-weight estimate=23.004472345314298 ms.
  - self mark (): n=89, sample-weight estimate=11.699417364188415 ms.
  - self mark (): n=89, sample-weight estimate=11.699417364188415 ms.
- GC collector MinorGC PID 273219: n=2, duration median/p90=1.666/2.379 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273219: n=2, median/p90=0.002/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED PID 273219: n=1, median/p90=0.167/0.167 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273219: n=2, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273219: n=2, median/p90=0.005/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273219: n=2, median/p90=0.008/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273219: n=2, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273219: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273219: n=2, median/p90=0.002/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEPING PID 273219: n=1, median/p90=0.007/0.007 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS PID 273219: n=1, median/p90=0.007/0.007 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_SWEEP PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273219: n=2, median/p90=1.348/2.203 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273219: n=9, median/p90=0.465/1.21 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=2, median/p90=0.022/0.109 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=4, median/p90=0.111/0.142 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273219: n=2, median/p90=0.032/0.065 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273219: n=2, median/p90=0.003/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273219: n=2, median/p90=1.324/2.176 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273219: n=2, median/p90=0.019/0.021 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273219: n=2, median/p90=0.011/0.058 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273219: n=3, median/p90=0.511/0.864 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273219: n=2, median/p90=0.765/1.257 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273219: n=2, median/p90=0.014/0.014 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273219: n=2, median/p90=0.087/0.171 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273219: n=2, median/p90=0.181/0.416 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273219: n=2, median/p90=0.183/0.186 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=2, median/p90=0.134/0.159 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=2, median/p90=0.146/0.151 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273219: n=2, median/p90=0.002/0.003 ms (do not sum nested phases).

#### sample-2 (2265415804265–2265416603676 µs)

- V8 profile PID 273219, sampled TID 273219, profile 0x1: n=6095, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=832, sample-weight estimate=109.12386415094339 ms.
  - self (idle) (): n=813, sample-weight estimate=106.63185283018868 ms.
  - self (program) (): n=789, sample-weight estimate=103.48404905660377 ms.
  - self getBoundingClientRect (): n=432, sample-weight estimate=56.6604679245283 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=187, sample-weight estimate=24.526637735849057 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=168, sample-weight estimate=22.03462641509434 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=95, sample-weight estimate=12.460056603773584 ms.
  - self measure (): n=90, sample-weight estimate=11.804264150943396 ms.
- GC collector MinorGC PID 273219: n=1, duration median/p90=2.962/2.962 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.01/0.01 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273219: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273219: n=1, median/p90=2.838/2.838 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273219: n=3, median/p90=0.656/0.782 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=2, median/p90=0.099/0.156 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273219: n=1, median/p90=0.056/0.056 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273219: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273219: n=1, median/p90=2.806/2.806 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273219: n=1, median/p90=0.019/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273219: n=1, median/p90=0.038/0.038 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273219: n=1, median/p90=1.015/1.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273219: n=1, median/p90=1.4/1.4 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273219: n=1, median/p90=0.019/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273219: n=1, median/p90=0.173/0.173 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273219: n=1, median/p90=0.228/0.228 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273219: n=1, median/p90=0.899/0.899 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.208/0.208 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=1, median/p90=0.17/0.17 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-3 (2265416603729–2265417403254 µs)

- V8 profile PID 273219, sampled TID 273219, profile 0x1: n=6142, sample-weight estimate=unavailable ms.
  - self (idle) (): n=937, sample-weight estimate=121.97247232171932 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=845, sample-weight estimate=109.99651986323674 ms.
  - self (program) (): n=785, sample-weight estimate=102.1861160859655 ms.
  - self getBoundingClientRect (): n=421, sample-weight estimate=54.80299983718659 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=177, sample-weight estimate=23.04069114295018 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=170, sample-weight estimate=22.129477368935202 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=93, sample-weight estimate=12.106125854770434 ms.
  - self mark (): n=91, sample-weight estimate=11.845779062194726 ms.
- GC collector MinorGC PID 273219: n=1, duration median/p90=2.146/2.146 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273219: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273219: n=1, median/p90=2.012/2.012 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273219: n=4, median/p90=0.517/0.845 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.246/0.246 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=2, median/p90=0.139/0.148 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273219: n=1, median/p90=0.044/0.044 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273219: n=1, median/p90=1.986/1.986 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273219: n=1, median/p90=0.027/0.027 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273219: n=1, median/p90=0.022/0.022 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273219: n=1, median/p90=1.059/1.059 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273219: n=1, median/p90=1.222/1.222 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273219: n=1, median/p90=0.015/0.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273219: n=1, median/p90=0.141/0.141 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273219: n=1, median/p90=0.322/0.322 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273219: n=1, median/p90=0.188/0.188 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.294/0.294 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=1, median/p90=0.162/0.162 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-4 (2265417403301–2265418203590 µs)

- V8 profile PID 273219, sampled TID 273219, profile 0x1: n=6154, sample-weight estimate=unavailable ms.
  - self (idle) (): n=924, sample-weight estimate=120.16038934026649 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=834, sample-weight estimate=108.45645531361717 ms.
  - self (program) (): n=779, sample-weight estimate=101.30405118622035 ms.
  - self getBoundingClientRect (): n=432, sample-weight estimate=56.17888332791681 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=181, sample-weight estimate=23.537911764705882 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=172, sample-weight estimate=22.36751836204095 ms.
  - self mark (): n=95, sample-weight estimate=12.354152583685408 ms.
  - self measure (): n=91, sample-weight estimate=11.833977738056548 ms.
- GC collector MinorGC PID 273219: n=1, duration median/p90=2.416/2.416 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273219: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273219: n=1, median/p90=2.285/2.285 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273219: n=3, median/p90=0.821/0.847 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.238/0.238 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=2, median/p90=0.149/0.162 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273219: n=1, median/p90=0.041/0.041 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273219: n=1, median/p90=2.259/2.259 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273219: n=1, median/p90=0.027/0.027 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273219: n=1, median/p90=0.023/0.023 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273219: n=1, median/p90=1.306/1.306 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273219: n=1, median/p90=1.47/1.47 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273219: n=1, median/p90=0.015/0.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273219: n=1, median/p90=0.142/0.142 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273219: n=1, median/p90=0.301/0.301 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273219: n=1, median/p90=0.207/0.207 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.282/0.282 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=1, median/p90=0.168/0.168 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-5 (2265418203676–2265419003918 µs)

- V8 profile PID 273219, sampled TID 273219, profile 0x1: n=6100, sample-weight estimate=unavailable ms.
  - self (idle) (): n=899, sample-weight estimate=117.93730459016393 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=859, sample-weight estimate=112.68981606557377 ms.
  - self (program) (): n=800, sample-weight estimate=104.94977049180328 ms.
  - self getBoundingClientRect (): n=434, sample-weight estimate=56.935250491803274 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=172, sample-weight estimate=22.564200655737704 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=167, sample-weight estimate=21.908264590163935 ms.
  - self mark (): n=92, sample-weight estimate=12.069223606557376 ms.
  - self measure (): n=89, sample-weight estimate=11.675661967213115 ms.
- GC collector MinorGC PID 273219: n=1, duration median/p90=2.24/2.24 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273219: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273219: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273219: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273219: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273219: n=1, median/p90=2.1/2.1 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273219: n=2, median/p90=0.81/1.011 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.231/0.231 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=1, median/p90=0.176/0.176 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273219: n=1, median/p90=0.04/0.04 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273219: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273219: n=1, median/p90=2.067/2.067 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273219: n=1, median/p90=0.023/0.023 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273219: n=1, median/p90=0.031/0.031 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273219: n=2, median/p90=0.003/0.835 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273219: n=1, median/p90=1.292/1.292 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273219: n=1, median/p90=0.024/0.024 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273219: n=1, median/p90=0.173/0.173 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273219: n=1, median/p90=0.283/0.283 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273219: n=1, median/p90=0.232/0.232 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273219: n=1, median/p90=0.264/0.264 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273219: n=1, median/p90=0.196/0.196 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273219: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

### chromium 159.0.8154.112 — tree-expand-collapse-2026-12-28T01-59-14-752Z.isolation.json

#### sample-1 (2265428176845–2265428977377 µs)

- V8 profile PID 273404, sampled TID 273404, profile 0x1: n=6228, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=871, sample-weight estimate=111.95622543352601 ms.
  - self (idle) (): n=842, sample-weight estimate=108.2286358381503 ms.
  - self (program) (): n=834, sample-weight estimate=107.20033526011561 ms.
  - self getBoundingClientRect (): n=428, sample-weight estimate=55.01408092485549 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=187, sample-weight estimate=24.036526011560696 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=178, sample-weight estimate=22.879687861271677 ms.
  - self mark (): n=93, sample-weight estimate=11.953994219653179 ms.
  - self mark (): n=91, sample-weight estimate=11.696919075144509 ms.
- GC collector MinorGC PID 273404: n=2, duration median/p90=2.123/2.156 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273404: n=2, median/p90=0.002/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED PID 273404: n=1, median/p90=0.164/0.164 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273404: n=2, median/p90=0.004/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273404: n=2, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273404: n=2, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273404: n=2, median/p90=0.003/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273404: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273404: n=2, median/p90=0.003/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEPING PID 273404: n=1, median/p90=0.015/0.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS PID 273404: n=1, median/p90=0.007/0.007 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_SWEEP PID 273404: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273404: n=2, median/p90=1.807/2.011 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273404: n=9, median/p90=0.274/1.305 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=3, median/p90=0.077/0.086 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=4, median/p90=0.153/0.163 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273404: n=2, median/p90=0.033/0.06 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273404: n=2, median/p90=0.003/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273404: n=2, median/p90=1.783/1.982 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273404: n=2, median/p90=0.018/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273404: n=2, median/p90=0.043/0.049 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273404: n=3, median/p90=0.285/0.378 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273404: n=2, median/p90=0.916/1.357 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273404: n=2, median/p90=0.014/0.016 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273404: n=2, median/p90=0.091/0.166 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273404: n=2, median/p90=0.118/0.152 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273404: n=2, median/p90=0.223/0.467 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=2, median/p90=0.095/0.113 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=2, median/p90=0.185/0.445 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273404: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-2 (2265428977508–2265429777377 µs)

- V8 profile PID 273404, sampled TID 273404, profile 0x1: n=6134, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=881, sample-weight estimate=114.88173932181284 ms.
  - self (program) (): n=825, sample-weight estimate=107.57938131724812 ms.
  - self (idle) (): n=818, sample-weight estimate=106.66658656667754 ms.
  - self getBoundingClientRect (): n=416, sample-weight estimate=54.24608803390936 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=200, sample-weight estimate=26.079850016302576 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=161, sample-weight estimate=20.994279263123573 ms.
  - self mark (): n=90, sample-weight estimate=11.735932507336159 ms.
  - self mark (): n=89, sample-weight estimate=11.605533257254645 ms.
- GC collector MinorGC PID 273404: n=1, duration median/p90=3.311/3.311 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273404: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273404: n=1, median/p90=0.01/0.01 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273404: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273404: n=1, median/p90=3.164/3.164 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273404: n=4, median/p90=1.445/1.549 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=2, median/p90=0.078/0.08 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=2, median/p90=0.138/0.138 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273404: n=1, median/p90=0.059/0.059 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273404: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273404: n=1, median/p90=3.136/3.136 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273404: n=1, median/p90=0.019/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273404: n=1, median/p90=0.051/0.051 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273404: n=1, median/p90=1.347/1.347 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273404: n=1, median/p90=1.605/1.605 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273404: n=1, median/p90=0.021/0.021 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273404: n=1, median/p90=0.23/0.23 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273404: n=1, median/p90=0.863/0.863 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273404: n=1, median/p90=0.357/0.357 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=1, median/p90=0.095/0.095 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=1, median/p90=0.155/0.155 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-3 (2265429777429–2265430576849 µs)

- V8 profile PID 273404, sampled TID 273404, profile 0x1: n=6091, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=879, sample-weight estimate=115.36532260712526 ms.
  - self (idle) (): n=841, sample-weight estimate=110.37797077655557 ms.
  - self (program) (): n=808, sample-weight estimate=106.04684945000821 ms.
  - self getBoundingClientRect (): n=398, sample-weight estimate=52.23594812017731 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=198, sample-weight estimate=25.98672795928419 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=171, sample-weight estimate=22.44308323756362 ms.
  - self mark (): n=92, sample-weight estimate=12.074641274010837 ms.
  - self mark (): n=90, sample-weight estimate=11.812149072401905 ms.
- GC collector MinorGC PID 273404: n=1, duration median/p90=2.079/2.079 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273404: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273404: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273404: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273404: n=1, median/p90=1.936/1.936 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273404: n=3, median/p90=0.721/0.879 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=2, median/p90=0.141/0.161 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273404: n=1, median/p90=0.043/0.043 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273404: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273404: n=1, median/p90=1.912/1.912 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273404: n=1, median/p90=0.019/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273404: n=1, median/p90=0.018/0.018 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273404: n=1, median/p90=1.004/1.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273404: n=1, median/p90=1.198/1.198 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273404: n=1, median/p90=0.016/0.016 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273404: n=1, median/p90=0.149/0.149 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273404: n=1, median/p90=0.23/0.23 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273404: n=1, median/p90=0.213/0.213 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=1, median/p90=0.208/0.208 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=1, median/p90=0.169/0.169 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-4 (2265430576899–2265431379367 µs)

- V8 profile PID 273404, sampled TID 273404, profile 0x1: n=6090, sample-weight estimate=unavailable ms.
  - self (idle) (): n=869, sample-weight estimate=114.50651756978654 ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=832, sample-weight estimate=109.63109622331692 ms.
  - self (program) (): n=815, sample-weight estimate=107.39103776683086 ms.
  - self getBoundingClientRect (): n=423, sample-weight estimate=55.737925123152706 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=181, sample-weight estimate=23.850034154351395 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=168, sample-weight estimate=22.137048275862067 ms.
  - self mark (): n=92, sample-weight estimate=12.122669293924465 ms.
  - self mark (): n=88, sample-weight estimate=11.59559671592775 ms.
- GC collector MinorGC PID 273404: n=1, duration median/p90=2.183/2.183 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273404: n=1, median/p90=0.011/0.011 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273404: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273404: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273404: n=1, median/p90=2.024/2.024 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273404: n=2, median/p90=0.683/1.036 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=1, median/p90=0.119/0.119 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=2, median/p90=0.04/0.382 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273404: n=1, median/p90=0.049/0.049 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273404: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273404: n=1, median/p90=1.997/1.997 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273404: n=1, median/p90=0.026/0.026 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273404: n=1, median/p90=0.024/0.024 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273404: n=2, median/p90=0.026/0.841 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273404: n=1, median/p90=1.078/1.078 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273404: n=1, median/p90=0.016/0.016 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273404: n=1, median/p90=0.179/0.179 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273404: n=1, median/p90=0.167/0.167 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273404: n=1, median/p90=0.443/0.443 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=1, median/p90=0.132/0.132 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=1, median/p90=0.267/0.267 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-5 (2265431379443–2265432178009 µs)

- V8 profile PID 273404, sampled TID 273404, profile 0x1: n=6046, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=869, sample-weight estimate=114.7790033079722 ms.
  - self (idle) (): n=856, sample-weight estimate=113.0619411180946 ms.
  - self (program) (): n=818, sample-weight estimate=108.04283625537545 ms.
  - self getBoundingClientRect (): n=384, sample-weight estimate=50.71937545484617 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=204, sample-weight estimate=26.944668210387032 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=171, sample-weight estimate=22.585971882236187 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=101, sample-weight estimate=13.340252398279853 ms.
  - self  (http://localhost:5173/src/components/tree/TreeWidget.vue): n=96, sample-weight estimate=12.679843863711543 ms.
- GC collector MinorGC PID 273404: n=1, duration median/p90=2.67/2.67 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 273404: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 273404: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 273404: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 273404: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 273404: n=1, median/p90=2.51/2.51 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 273404: n=4, median/p90=0.393/0.991 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=1, median/p90=0.149/0.149 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=1, median/p90=0.226/0.226 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 273404: n=1, median/p90=0.061/0.061 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 273404: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 273404: n=1, median/p90=2.483/2.483 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 273404: n=1, median/p90=0.022/0.022 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 273404: n=1, median/p90=0.034/0.034 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 273404: n=1, median/p90=1.071/1.071 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 273404: n=1, median/p90=1.423/1.423 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 273404: n=1, median/p90=0.016/0.016 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 273404: n=1, median/p90=0.331/0.331 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 273404: n=1, median/p90=0.332/0.332 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 273404: n=1, median/p90=0.408/0.408 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 273404: n=1, median/p90=0.297/0.297 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 273404: n=1, median/p90=0.236/0.236 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 273404: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

### firefox 162.0.1 — tree-expand-collapse-2026-12-28T01-59-27-984Z-273463.isolation.json

#### sample-1 (7395.88824871875–8209.03602771875 ms)

- Parent Process / GeckoMain (PID 273481, TID 273481): n=776, sample-interval estimate=776 ms.
  - self 0x7fea554a4252: n=744, sample-interval estimate=744 ms.
  - self 0x7fea4c389ab0: n=10, sample-interval estimate=10 ms.
  - self 0x7fea55575015: n=4, sample-interval estimate=4 ms.
  - self 0x7fea55575010: n=2, sample-interval estimate=2 ms.
  - self 0x134164f68955: n=1, sample-interval estimate=1 ms.
  - self 0x5646db8d9c87: n=1, sample-interval estimate=1 ms.
  - self 0x7fea461b1f4a: n=1, sample-interval estimate=1 ms.
  - self 0x7fea4627bba0: n=1, sample-interval estimate=1 ms.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Parent Process / Renderer (PID 273481, TID 273537): n=776, sample-interval estimate=776 ms.
  - self 0x7fea554a4250: n=569, sample-interval estimate=569 ms.
  - self 0x7fea5549a859: n=26, sample-interval estimate=26 ms.
  - self 0x7fea429e6d14: n=25, sample-interval estimate=25 ms.
  - self 0x7fea5551d7cd: n=14, sample-interval estimate=14 ms.
  - self 0x7fea491d9b57: n=10, sample-interval estimate=10 ms.
  - self 0x7fea429e7fa5: n=6, sample-interval estimate=6 ms.
  - self 0x7fea48fb58d8: n=5, sample-interval estimate=5 ms.
  - self 0x7fea48fdea01: n=5, sample-interval estimate=5 ms.
- Parent Process / Compositor (PID 273481, TID 273553): n=776, sample-interval estimate=776 ms.
  - self 0x7fea554a4250: n=748, sample-interval estimate=748 ms.
  - self 0x7fea5551d7cd: n=14, sample-interval estimate=14 ms.
  - self 0x7fea5549f009: n=7, sample-interval estimate=7 ms.
  - self 0x7fea554a4252: n=2, sample-interval estimate=2 ms.
  - self 0x5646db8d96bf: n=1, sample-interval estimate=1 ms.
  - self 0x7fea4255daa4: n=1, sample-interval estimate=1 ms.
  - self 0x7fea55498420: n=1, sample-interval estimate=1 ms.
  - self 0x7fea5549eed7: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273481, TID 273554): n=776, sample-interval estimate=776 ms.
  - self 0x7fea554a4250: n=776, sample-interval estimate=776 ms.
- Parent Process / DOM Worker (PID 273481, TID 273646): n=776, sample-interval estimate=776 ms.
  - self 0x7fea554a4250: n=776, sample-interval estimate=776 ms.
- Parent Process / DOM Worker (PID 273481, TID 273662): n=776, sample-interval estimate=776 ms.
  - self 0x7fea554a4250: n=772, sample-interval estimate=772 ms.
  - self 0x7fea45aa15b0: n=1, sample-interval estimate=1 ms.
  - self 0x7fea4694ae5a: n=1, sample-interval estimate=1 ms.
  - self 0x7fea554a4252: n=1, sample-interval estimate=1 ms.
  - self 0x7fea55574eb2: n=1, sample-interval estimate=1 ms.
  - GC marker CC [GC / CC, phase=interval-end]: n=2.
  - GC marker CC [GC / CC, phase=interval-start]: n=2.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=2.
- WebExtensions / GeckoMain (PID 273562, TID 273562): n=805, sample-interval estimate=805 ms.
  - self 0x7fcefcaa4252: n=805, sample-interval estimate=805 ms.
- Web Content / GeckoMain (PID 273607, TID 273607): n=789, sample-interval estimate=789 ms.
  - self 0x7fcefcaa4252: n=99, sample-interval estimate=99 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[531]: n=49, sample-interval estimate=49 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[531]: n=28, sample-interval estimate=28 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[531]: n=21, sample-interval estimate=21 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[531]: n=20, sample-interval estimate=20 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[531]: n=20, sample-interval estimate=20 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[531]: n=19, sample-interval estimate=19 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[531]: n=11, sample-interval estimate=11 ms.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=12.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=11.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=7.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=4.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-overlap]: n=1.
- Utility Process / GeckoMain (PID 273667, TID 273667): n=805, sample-interval estimate=805 ms.
  - self 0x7fcefcaa4252: n=805, sample-interval estimate=805 ms.

#### sample-2 (8209.10755871875–9075.80786571875 ms)

- Parent Process / GeckoMain (PID 273481, TID 273481): n=819, sample-interval estimate=819 ms.
  - self 0x7fea554a4252: n=817, sample-interval estimate=817 ms.
  - self 0x5646db8d9c4c: n=1, sample-interval estimate=1 ms.
  - self 0x7fea4c394bf1: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 273481, TID 273537): n=819, sample-interval estimate=819 ms.
  - self 0x7fea554a4250: n=680, sample-interval estimate=680 ms.
  - self 0x7fea491d9b57: n=13, sample-interval estimate=13 ms.
  - self 0x7fea491d9bb9: n=7, sample-interval estimate=7 ms.
  - self 0x7fea48fb57fa: n=5, sample-interval estimate=5 ms.
  - self 0x7fea48fdea01: n=5, sample-interval estimate=5 ms.
  - self 0x7fea48fb58d8: n=4, sample-interval estimate=4 ms.
  - self 0x7fea48fb5860: n=3, sample-interval estimate=3 ms.
  - self 0x7fea48fe91f6: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273481, TID 273553): n=819, sample-interval estimate=819 ms.
  - self 0x7fea554a4250: n=772, sample-interval estimate=772 ms.
  - self 0x7fea5551d7cd: n=27, sample-interval estimate=27 ms.
  - self 0x7fea554a4252: n=12, sample-interval estimate=12 ms.
  - self 0x7fea55c09c67: n=7, sample-interval estimate=7 ms.
  - self 0x7fea419cc4a4: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273481, TID 273554): n=820, sample-interval estimate=820 ms.
  - self 0x7fea554a4250: n=820, sample-interval estimate=820 ms.
- Parent Process / DOM Worker (PID 273481, TID 273646): n=820, sample-interval estimate=820 ms.
  - self 0x7fea554a4250: n=820, sample-interval estimate=820 ms.
- Parent Process / DOM Worker (PID 273481, TID 273662): n=820, sample-interval estimate=820 ms.
  - self 0x7fea554a4250: n=820, sample-interval estimate=820 ms.
- WebExtensions / GeckoMain (PID 273562, TID 273562): n=861, sample-interval estimate=861 ms.
  - self 0x7fcefcaa4252: n=861, sample-interval estimate=861 ms.
- Web Content / GeckoMain (PID 273607, TID 273607): n=844, sample-interval estimate=844 ms.
  - self 0x7fcefcaa4252: n=100, sample-interval estimate=100 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[531]: n=52, sample-interval estimate=52 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[531]: n=27, sample-interval estimate=27 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[531]: n=22, sample-interval estimate=22 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[531]: n=22, sample-interval estimate=22 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[531]: n=16, sample-interval estimate=16 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[531]: n=15, sample-interval estimate=15 ms.
  - self prepareDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:585:21)[531]: n=8, sample-interval estimate=8 ms.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=17.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=12.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=8.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=6.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Utility Process / GeckoMain (PID 273667, TID 273667): n=858, sample-interval estimate=858 ms.
  - self 0x7fcefcaa4252: n=858, sample-interval estimate=858 ms.

#### sample-3 (9075.98310271875–9876.19885271875 ms)

- Parent Process / GeckoMain (PID 273481, TID 273481): n=760, sample-interval estimate=760 ms.
  - self 0x7fea554a4252: n=757, sample-interval estimate=757 ms.
  - self 0x7fea4c396381: n=1, sample-interval estimate=1 ms.
  - self 0x7fea4c3a1cf6: n=1, sample-interval estimate=1 ms.
  - self 0x7fea55c09c67: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 273481, TID 273537): n=760, sample-interval estimate=760 ms.
  - self 0x7fea554a4250: n=615, sample-interval estimate=615 ms.
  - self 0x7fea491d9b57: n=19, sample-interval estimate=19 ms.
  - self 0x7fea48fb58d8: n=6, sample-interval estimate=6 ms.
  - self 0x7fea48fb5928: n=5, sample-interval estimate=5 ms.
  - self 0x7fea48fb57fa: n=4, sample-interval estimate=4 ms.
  - self 0x7fea5551d7cd: n=4, sample-interval estimate=4 ms.
  - self 0x7fea48fb5790: n=3, sample-interval estimate=3 ms.
  - self 0x7fea48fb57da: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273481, TID 273553): n=760, sample-interval estimate=760 ms.
  - self 0x7fea554a4250: n=729, sample-interval estimate=729 ms.
  - self 0x7fea554a4252: n=16, sample-interval estimate=16 ms.
  - self 0x7fea5551d7cd: n=7, sample-interval estimate=7 ms.
  - self 0x7fea55c09c67: n=3, sample-interval estimate=3 ms.
  - self 0x5646db8dc563: n=1, sample-interval estimate=1 ms.
  - self 0x7fea419cbb9a: n=1, sample-interval estimate=1 ms.
  - self 0x7fea419d88b0: n=1, sample-interval estimate=1 ms.
  - self 0x7fea425b430c: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273481, TID 273554): n=760, sample-interval estimate=760 ms.
  - self 0x7fea554a4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 273481, TID 273646): n=760, sample-interval estimate=760 ms.
  - self 0x7fea554a4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 273481, TID 273662): n=760, sample-interval estimate=760 ms.
  - self 0x7fea554a4250: n=760, sample-interval estimate=760 ms.
- WebExtensions / GeckoMain (PID 273562, TID 273562): n=793, sample-interval estimate=793 ms.
  - self 0x7fcefcaa4252: n=793, sample-interval estimate=793 ms.
- Web Content / GeckoMain (PID 273607, TID 273607): n=761, sample-interval estimate=761 ms.
  - self 0x7fcefcaa4252: n=152, sample-interval estimate=152 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[531]: n=50, sample-interval estimate=50 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[531]: n=31, sample-interval estimate=31 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[531]: n=24, sample-interval estimate=24 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[531]: n=20, sample-interval estimate=20 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[531]: n=13, sample-interval estimate=13 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[531]: n=13, sample-interval estimate=13 ms.
  - self 0x7fceee4959ba: n=7, sample-interval estimate=7 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273667, TID 273667): n=796, sample-interval estimate=796 ms.
  - self 0x7fcefcaa4252: n=796, sample-interval estimate=796 ms.

#### sample-4 (9876.24502371875–10676.51628971875 ms)

- Parent Process / GeckoMain (PID 273481, TID 273481): n=762, sample-interval estimate=762 ms.
  - self 0x7fea554a4252: n=761, sample-interval estimate=761 ms.
  - self 0x7fea55c09c67: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 273481, TID 273537): n=762, sample-interval estimate=762 ms.
  - self 0x7fea554a4250: n=605, sample-interval estimate=605 ms.
  - self 0x7fea55575003: n=23, sample-interval estimate=23 ms.
  - self 0x7fea491d9b57: n=12, sample-interval estimate=12 ms.
  - self 0x7fea48fb58d8: n=5, sample-interval estimate=5 ms.
  - self 0x7fea5549a859: n=4, sample-interval estimate=4 ms.
  - self 0x7fea48fb57ec: n=3, sample-interval estimate=3 ms.
  - self 0x7fea48fb5928: n=3, sample-interval estimate=3 ms.
  - self 0x7fea491d9bb9: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273481, TID 273553): n=762, sample-interval estimate=762 ms.
  - self 0x7fea554a4250: n=713, sample-interval estimate=713 ms.
  - self 0x7fea554a4252: n=24, sample-interval estimate=24 ms.
  - self 0x7fea41fce00a: n=10, sample-interval estimate=10 ms.
  - self 0x7fea5551d7cd: n=9, sample-interval estimate=9 ms.
  - self 0x5646db8d227f: n=1, sample-interval estimate=1 ms.
  - self 0x7fea41fd8590: n=1, sample-interval estimate=1 ms.
  - self 0x7fea4255cc2d: n=1, sample-interval estimate=1 ms.
  - self 0x7fea425b5798: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273481, TID 273554): n=762, sample-interval estimate=762 ms.
  - self 0x7fea554a4250: n=762, sample-interval estimate=762 ms.
- Parent Process / DOM Worker (PID 273481, TID 273646): n=762, sample-interval estimate=762 ms.
  - self 0x7fea554a4250: n=762, sample-interval estimate=762 ms.
- Parent Process / DOM Worker (PID 273481, TID 273662): n=762, sample-interval estimate=762 ms.
  - self 0x7fea554a4250: n=762, sample-interval estimate=762 ms.
- WebExtensions / GeckoMain (PID 273562, TID 273562): n=795, sample-interval estimate=795 ms.
  - self 0x7fcefcaa4252: n=795, sample-interval estimate=795 ms.
- Web Content / GeckoMain (PID 273607, TID 273607): n=786, sample-interval estimate=786 ms.
  - self 0x7fcefcaa4252: n=151, sample-interval estimate=151 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[531]: n=74, sample-interval estimate=74 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[531]: n=37, sample-interval estimate=37 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[531]: n=20, sample-interval estimate=20 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[531]: n=18, sample-interval estimate=18 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[531]: n=16, sample-interval estimate=16 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[531]: n=10, sample-interval estimate=10 ms.
  - self prepareDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:585:21)[531]: n=10, sample-interval estimate=10 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Utility Process / GeckoMain (PID 273667, TID 273667): n=800, sample-interval estimate=800 ms.
  - self 0x7fcefcaa4252: n=800, sample-interval estimate=800 ms.

#### sample-5 (10676.57220371875–11475.94571571875 ms)

- Parent Process / GeckoMain (PID 273481, TID 273481): n=761, sample-interval estimate=761 ms.
  - self 0x7fea554a4252: n=747, sample-interval estimate=747 ms.
  - self 0x5646db8d6390: n=14, sample-interval estimate=14 ms.
- Parent Process / Renderer (PID 273481, TID 273537): n=761, sample-interval estimate=761 ms.
  - self 0x7fea554a4250: n=616, sample-interval estimate=616 ms.
  - self 0x7fea491d9b57: n=19, sample-interval estimate=19 ms.
  - self 0x7fea48fb58d8: n=6, sample-interval estimate=6 ms.
  - self 0x7fea48fdea01: n=4, sample-interval estimate=4 ms.
  - self 0x7fea48fb57ec: n=3, sample-interval estimate=3 ms.
  - self 0x7fea48fb58eb: n=3, sample-interval estimate=3 ms.
  - self 0x7fea4918ca12: n=3, sample-interval estimate=3 ms.
  - self 0x7fea4918d7f8: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273481, TID 273553): n=761, sample-interval estimate=761 ms.
  - self 0x7fea554a4250: n=724, sample-interval estimate=724 ms.
  - self 0x7fea420247d0: n=11, sample-interval estimate=11 ms.
  - self 0x7fea554a4252: n=9, sample-interval estimate=9 ms.
  - self 0x7fea5551d7cd: n=5, sample-interval estimate=5 ms.
  - self 0x7fea45aa25c0: n=3, sample-interval estimate=3 ms.
  - self 0x7fea55498420: n=2, sample-interval estimate=2 ms.
  - self 0x7fea55c09c67: n=2, sample-interval estimate=2 ms.
  - self 0x7fea48c447ff: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273481, TID 273554): n=761, sample-interval estimate=761 ms.
  - self 0x7fea554a4250: n=761, sample-interval estimate=761 ms.
- Parent Process / DOM Worker (PID 273481, TID 273646): n=761, sample-interval estimate=761 ms.
  - self 0x7fea554a4250: n=761, sample-interval estimate=761 ms.
- Parent Process / DOM Worker (PID 273481, TID 273662): n=761, sample-interval estimate=761 ms.
  - self 0x7fea554a4250: n=761, sample-interval estimate=761 ms.
- WebExtensions / GeckoMain (PID 273562, TID 273562): n=795, sample-interval estimate=795 ms.
  - self 0x7fcefcaa4252: n=776, sample-interval estimate=776 ms.
  - self 0x7fceee6e8e6b: n=2, sample-interval estimate=2 ms.
  - self 0x7fceea3304e0: n=1, sample-interval estimate=1 ms.
  - self 0x7fceea3491f8: n=1, sample-interval estimate=1 ms.
  - self 0x7fceea3de8d0: n=1, sample-interval estimate=1 ms.
  - self 0x7fceea470df0: n=1, sample-interval estimate=1 ms.
  - self 0x7fceee448c7f: n=1, sample-interval estimate=1 ms.
  - self 0x7fceee6a8fcd: n=1, sample-interval estimate=1 ms.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=4.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Web Content / GeckoMain (PID 273607, TID 273607): n=769, sample-interval estimate=769 ms.
  - self 0x7fcefcaa4252: n=160, sample-interval estimate=160 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[531]: n=53, sample-interval estimate=53 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[531]: n=31, sample-interval estimate=31 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[531]: n=19, sample-interval estimate=19 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[531]: n=18, sample-interval estimate=18 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[531]: n=17, sample-interval estimate=17 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[531]: n=16, sample-interval estimate=16 ms.
  - self prepareDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:585:21)[531]: n=9, sample-interval estimate=9 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273667, TID 273667): n=792, sample-interval estimate=792 ms.
  - self 0x7fcefcaa4252: n=792, sample-interval estimate=792 ms.

### firefox 162.0.1 — tree-expand-collapse-2026-12-28T01-59-42-431Z-273703.isolation.json

#### sample-1 (7390.099042328125–8202.869813328125 ms)

- Parent Process / GeckoMain (PID 273721, TID 273721): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4252: n=733, sample-interval estimate=733 ms.
  - self 0x7f06a1d7500b: n=3, sample-interval estimate=3 ms.
  - self 0x7f0692c7b892: n=2, sample-interval estimate=2 ms.
  - self 0x7f0692c7dce6: n=2, sample-interval estimate=2 ms.
  - self 0x7f0692c7dce9: n=2, sample-interval estimate=2 ms.
  - self 0x7f06a1d74eed: n=2, sample-interval estimate=2 ms.
  - self 0x55ea0d949c5d: n=1, sample-interval estimate=1 ms.
  - self 0x7f0691bb3720: n=1, sample-interval estimate=1 ms.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Parent Process / Renderer (PID 273721, TID 273774): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=606, sample-interval estimate=606 ms.
  - self 0x7f0695bd9b57: n=15, sample-interval estimate=15 ms.
  - self 0x7f06959b57c8: n=4, sample-interval estimate=4 ms.
  - self 0x7f06959c45c5: n=4, sample-interval estimate=4 ms.
  - self 0x7f06a1d1d7cd: n=4, sample-interval estimate=4 ms.
  - self 0x7f06959b5795: n=3, sample-interval estimate=3 ms.
  - self 0x7f06959b57ec: n=3, sample-interval estimate=3 ms.
  - self 0x7f06959b5826: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273721, TID 273790): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=733, sample-interval estimate=733 ms.
  - self 0x7f06a1ca4252: n=18, sample-interval estimate=18 ms.
  - self 0x7f06a1d1c46b: n=3, sample-interval estimate=3 ms.
  - self 0x7f068eecdef1: n=2, sample-interval estimate=2 ms.
  - self 0x7f068e9bedbb: n=1, sample-interval estimate=1 ms.
  - self 0x7f068e9d69ac: n=1, sample-interval estimate=1 ms.
  - self 0x7f068efa1bec: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1d1d7cd: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273721, TID 273791): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 273721, TID 273886): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 273721, TID 273901): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=756, sample-interval estimate=756 ms.
  - self 0x7f0692cb934d: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1c98420: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1c9a859: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1ca4252: n=1, sample-interval estimate=1 ms.
  - GC marker CC [GC / CC, phase=interval-end]: n=2.
  - GC marker CC [GC / CC, phase=interval-start]: n=2.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=2.
- WebExtensions / GeckoMain (PID 273799, TID 273799): n=781, sample-interval estimate=781 ms.
  - self 0x7efd0aca4252: n=781, sample-interval estimate=781 ms.
- Web Content / GeckoMain (PID 273847, TID 273847): n=756, sample-interval estimate=756 ms.
  - self 0x7efd0aca4252: n=86, sample-interval estimate=86 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[72]: n=47, sample-interval estimate=47 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[72]: n=35, sample-interval estimate=35 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[72]: n=33, sample-interval estimate=33 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[72]: n=24, sample-interval estimate=24 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[72]: n=14, sample-interval estimate=14 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[72]: n=6, sample-interval estimate=6 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[72]: n=6, sample-interval estimate=6 ms.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=8.
  - GC marker Parallel marking donated work [GC / CC, phase=instant]: n=6.
  - GC marker Parallel marking ran [GC / CC, phase=interval-contained]: n=6.
  - GC marker Parallel marking wait [GC / CC, phase=interval-contained]: n=4.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=3.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=3.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-overlap]: n=1.
- Utility Process / GeckoMain (PID 273904, TID 273904): n=792, sample-interval estimate=792 ms.
  - self 0x7efd0aca4252: n=792, sample-interval estimate=792 ms.

#### sample-2 (8202.933829328125–9003.899011328125 ms)

- Parent Process / GeckoMain (PID 273721, TID 273721): n=782, sample-interval estimate=782 ms.
  - self 0x7f06a1ca4252: n=772, sample-interval estimate=772 ms.
  - self 0x7f0698d89b98: n=10, sample-interval estimate=10 ms.
- Parent Process / Renderer (PID 273721, TID 273774): n=782, sample-interval estimate=782 ms.
  - self 0x7f06a1ca4250: n=622, sample-interval estimate=622 ms.
  - self 0x7f06959dea01: n=11, sample-interval estimate=11 ms.
  - self 0x7f0695bd9b57: n=10, sample-interval estimate=10 ms.
  - self 0x7f0695bbe26d: n=5, sample-interval estimate=5 ms.
  - self 0x7f0695bd9bb9: n=4, sample-interval estimate=4 ms.
  - self 0x7f06959b57fa: n=3, sample-interval estimate=3 ms.
  - self 0x7f06959b588b: n=3, sample-interval estimate=3 ms.
  - self 0x7f06959b58d8: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273721, TID 273790): n=782, sample-interval estimate=782 ms.
  - self 0x7f06a1ca4250: n=761, sample-interval estimate=761 ms.
  - self 0x7f06a1ca4252: n=7, sample-interval estimate=7 ms.
  - self 0x7f06a1d1d7cd: n=6, sample-interval estimate=6 ms.
  - self 0x7f06a1d759a3: n=2, sample-interval estimate=2 ms.
  - self 0x55ea0d9496e5: n=1, sample-interval estimate=1 ms.
  - self 0x7f068e9df230: n=1, sample-interval estimate=1 ms.
  - self 0x7f0693d17006: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1c9841e: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273721, TID 273791): n=782, sample-interval estimate=782 ms.
  - self 0x7f06a1ca4250: n=782, sample-interval estimate=782 ms.
- Parent Process / DOM Worker (PID 273721, TID 273886): n=782, sample-interval estimate=782 ms.
  - self 0x7f06a1ca4250: n=782, sample-interval estimate=782 ms.
- Parent Process / DOM Worker (PID 273721, TID 273901): n=782, sample-interval estimate=782 ms.
  - self 0x7f06a1ca4250: n=782, sample-interval estimate=782 ms.
- WebExtensions / GeckoMain (PID 273799, TID 273799): n=795, sample-interval estimate=795 ms.
  - self 0x7efd0aca4252: n=795, sample-interval estimate=795 ms.
- Web Content / GeckoMain (PID 273847, TID 273847): n=783, sample-interval estimate=783 ms.
  - self 0x7efd0aca4252: n=115, sample-interval estimate=115 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[72]: n=65, sample-interval estimate=65 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[72]: n=30, sample-interval estimate=30 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[72]: n=30, sample-interval estimate=30 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[72]: n=20, sample-interval estimate=20 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[72]: n=16, sample-interval estimate=16 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[72]: n=10, sample-interval estimate=10 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[72]: n=8, sample-interval estimate=8 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=2.
- Utility Process / GeckoMain (PID 273904, TID 273904): n=800, sample-interval estimate=800 ms.
  - self 0x7efd0aca4252: n=800, sample-interval estimate=800 ms.

#### sample-3 (9003.943359328125–9803.758445328125 ms)

- Parent Process / GeckoMain (PID 273721, TID 273721): n=788, sample-interval estimate=788 ms.
  - self 0x7f06a1ca4252: n=785, sample-interval estimate=785 ms.
  - self 0x7f068ec41437: n=1, sample-interval estimate=1 ms.
  - self 0x7f0698d40bc9: n=1, sample-interval estimate=1 ms.
  - self 0x7f0698d89ab0: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 273721, TID 273774): n=788, sample-interval estimate=788 ms.
  - self 0x7f06a1ca4250: n=620, sample-interval estimate=620 ms.
  - self 0x7f0695bd9b57: n=19, sample-interval estimate=19 ms.
  - self 0x7f0695bd9bb9: n=9, sample-interval estimate=9 ms.
  - self 0x7f06959dea01: n=8, sample-interval estimate=8 ms.
  - self 0x7f06959b57fa: n=7, sample-interval estimate=7 ms.
  - self 0x7f06a24bdc67: n=7, sample-interval estimate=7 ms.
  - self 0x7f0695bbe26d: n=6, sample-interval estimate=6 ms.
  - self 0x7f06959b58d8: n=5, sample-interval estimate=5 ms.
- Parent Process / Compositor (PID 273721, TID 273790): n=788, sample-interval estimate=788 ms.
  - self 0x7f06a1ca4250: n=754, sample-interval estimate=754 ms.
  - self 0x7f06a1ca4252: n=32, sample-interval estimate=32 ms.
  - self 0x7f068e9d7eda: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1c9841e: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273721, TID 273791): n=788, sample-interval estimate=788 ms.
  - self 0x7f06a1ca4250: n=788, sample-interval estimate=788 ms.
- Parent Process / DOM Worker (PID 273721, TID 273886): n=788, sample-interval estimate=788 ms.
  - self 0x7f06a1ca4250: n=788, sample-interval estimate=788 ms.
- Parent Process / DOM Worker (PID 273721, TID 273901): n=788, sample-interval estimate=788 ms.
  - self 0x7f06a1ca4250: n=788, sample-interval estimate=788 ms.
- WebExtensions / GeckoMain (PID 273799, TID 273799): n=792, sample-interval estimate=792 ms.
  - self 0x7efd0aca4252: n=792, sample-interval estimate=792 ms.
- Web Content / GeckoMain (PID 273847, TID 273847): n=788, sample-interval estimate=788 ms.
  - self 0x7efd0aca4252: n=109, sample-interval estimate=109 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[72]: n=51, sample-interval estimate=51 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[72]: n=37, sample-interval estimate=37 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[72]: n=30, sample-interval estimate=30 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[72]: n=25, sample-interval estimate=25 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[72]: n=12, sample-interval estimate=12 ms.
  - self 0x7efcfc8a8fcd: n=11, sample-interval estimate=11 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[72]: n=11, sample-interval estimate=11 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273904, TID 273904): n=796, sample-interval estimate=796 ms.
  - self 0x7efd0aca4252: n=796, sample-interval estimate=796 ms.

#### sample-4 (9803.884429328125–10604.085873328126 ms)

- Parent Process / GeckoMain (PID 273721, TID 273721): n=780, sample-interval estimate=780 ms.
  - self 0x7f06a1ca4252: n=778, sample-interval estimate=778 ms.
  - self 0x55ea0d949c61: n=1, sample-interval estimate=1 ms.
  - self 0x7f068ea6abd6: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 273721, TID 273774): n=780, sample-interval estimate=780 ms.
  - self 0x7f06a1ca4250: n=597, sample-interval estimate=597 ms.
  - self 0x7f06a1c98420: n=34, sample-interval estimate=34 ms.
  - self 0x7f0695bd9b57: n=17, sample-interval estimate=17 ms.
  - self 0x7f06959b591f: n=4, sample-interval estimate=4 ms.
  - self 0x7f06959dea01: n=4, sample-interval estimate=4 ms.
  - self 0x7f06a1d1d7cd: n=4, sample-interval estimate=4 ms.
  - self 0x7f06959b57ec: n=3, sample-interval estimate=3 ms.
  - self 0x7f06959b57fa: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273721, TID 273790): n=780, sample-interval estimate=780 ms.
  - self 0x7f06a1ca4250: n=761, sample-interval estimate=761 ms.
  - self 0x55ea0d945d12: n=8, sample-interval estimate=8 ms.
  - self 0x7f06a1ca4252: n=4, sample-interval estimate=4 ms.
  - self 0x7f06a1d1d7cd: n=2, sample-interval estimate=2 ms.
  - self 0x7f068ea70e4e: n=1, sample-interval estimate=1 ms.
  - self 0x7f068ef57182: n=1, sample-interval estimate=1 ms.
  - self 0x7f06922dae04: n=1, sample-interval estimate=1 ms.
  - self 0x7f06924f2fdb: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273721, TID 273791): n=780, sample-interval estimate=780 ms.
  - self 0x7f06a1ca4250: n=780, sample-interval estimate=780 ms.
- Parent Process / DOM Worker (PID 273721, TID 273886): n=780, sample-interval estimate=780 ms.
  - self 0x7f06a1ca4250: n=780, sample-interval estimate=780 ms.
- Parent Process / DOM Worker (PID 273721, TID 273901): n=780, sample-interval estimate=780 ms.
  - self 0x7f06a1ca4250: n=780, sample-interval estimate=780 ms.
- WebExtensions / GeckoMain (PID 273799, TID 273799): n=797, sample-interval estimate=797 ms.
  - self 0x7efd0aca4252: n=797, sample-interval estimate=797 ms.
- Web Content / GeckoMain (PID 273847, TID 273847): n=783, sample-interval estimate=783 ms.
  - self 0x7efd0aca4252: n=120, sample-interval estimate=120 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[72]: n=56, sample-interval estimate=56 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[72]: n=43, sample-interval estimate=43 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[72]: n=23, sample-interval estimate=23 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[72]: n=19, sample-interval estimate=19 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[72]: n=16, sample-interval estimate=16 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[72]: n=12, sample-interval estimate=12 ms.
  - self 0x7efcfc8a8fcd: n=9, sample-interval estimate=9 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273904, TID 273904): n=795, sample-interval estimate=795 ms.
  - self 0x7efd0aca4252: n=795, sample-interval estimate=795 ms.

#### sample-5 (10604.140589328124–11430.329078328125 ms)

- Parent Process / GeckoMain (PID 273721, TID 273721): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4252: n=755, sample-interval estimate=755 ms.
  - self 0x7f06a1c9841e: n=4, sample-interval estimate=4 ms.
  - self 0x7f068e9d78a0: n=1, sample-interval estimate=1 ms.
- Parent Process / Renderer (PID 273721, TID 273774): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=557, sample-interval estimate=557 ms.
  - self 0x7f06a1c984a7: n=27, sample-interval estimate=27 ms.
  - self 0x7f06a1c98420: n=22, sample-interval estimate=22 ms.
  - self 0x7f0695bd9b57: n=11, sample-interval estimate=11 ms.
  - self 0x7f06959dea01: n=8, sample-interval estimate=8 ms.
  - self 0x7f06a1d1d7cd: n=8, sample-interval estimate=8 ms.
  - self 0x7f06959b5790: n=3, sample-interval estimate=3 ms.
  - self 0x7f06959c45c5: n=3, sample-interval estimate=3 ms.
- Parent Process / Compositor (PID 273721, TID 273790): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=738, sample-interval estimate=738 ms.
  - self 0x7f06a1ca4252: n=14, sample-interval estimate=14 ms.
  - self 0x7f068e3cc494: n=1, sample-interval estimate=1 ms.
  - self 0x7f068ea677bb: n=1, sample-interval estimate=1 ms.
  - self 0x7f068ef564cf: n=1, sample-interval estimate=1 ms.
  - self 0x7f068f3eff96: n=1, sample-interval estimate=1 ms.
  - self 0x7f069564210f: n=1, sample-interval estimate=1 ms.
  - self 0x7f06a1c9841e: n=1, sample-interval estimate=1 ms.
- Parent Process / CanvasRenderer (PID 273721, TID 273791): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 273721, TID 273886): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=760, sample-interval estimate=760 ms.
- Parent Process / DOM Worker (PID 273721, TID 273901): n=760, sample-interval estimate=760 ms.
  - self 0x7f06a1ca4250: n=760, sample-interval estimate=760 ms.
- WebExtensions / GeckoMain (PID 273799, TID 273799): n=815, sample-interval estimate=815 ms.
  - self 0x7efd0aca4252: n=797, sample-interval estimate=797 ms.
  - self 0x7efcfc8a8fcd: n=2, sample-interval estimate=2 ms.
  - self 0x564dc04e90d0: n=1, sample-interval estimate=1 ms.
  - self 0x7efcf8548502: n=1, sample-interval estimate=1 ms.
  - self 0x7efcf854e643: n=1, sample-interval estimate=1 ms.
  - self 0x7efcfa4dcc50: n=1, sample-interval estimate=1 ms.
  - self 0x7efcfc8d6b9e: n=1, sample-interval estimate=1 ms.
  - self 0x7efcfc8d6bbe: n=1, sample-interval estimate=1 ms.
  - GC marker ForgetSkippable [GC / CC, phase=interval-contained]: n=6.
  - GC marker GCSlice [GC / CC, phase=interval-contained]: n=4.
  - GC marker CC [GC / CC, phase=interval-end]: n=1.
  - GC marker CC [GC / CC, phase=interval-start]: n=1.
  - GC marker CCSlice [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMajor [GC / CC, phase=interval-contained]: n=1.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurge [GC / CC, phase=interval-contained]: n=1.
  - GC marker LazyPurgePeek [GC / CC, phase=instant]: n=1.
- Web Content / GeckoMain (PID 273847, TID 273847): n=783, sample-interval estimate=783 ms.
  - self 0x7efd0aca4252: n=137, sample-interval estimate=137 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:824:15)[72]: n=56, sample-interval estimate=56 ms.
  - self track (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:760:7)[72]: n=37, sample-interval estimate=37 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1389:30)[72]: n=28, sample-interval estimate=28 ms.
  - self get (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1104:5)[72]: n=23, sample-interval estimate=23 ms.
  - self isRef (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:1433:15)[72]: n=21, sample-interval estimate=21 ms.
  - self makeMap/< (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:11:9)[72]: n=10, sample-interval estimate=10 ms.
  - self cleanupDeps (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf:592:21)[72]: n=8, sample-interval estimate=8 ms.
  - GC marker GCMinor [GC / CC, phase=interval-contained]: n=1.
- Utility Process / GeckoMain (PID 273904, TID 273904): n=808, sample-interval estimate=808 ms.
  - self 0x7efd0aca4252: n=808, sample-interval estimate=808 ms.

### chromium 159.0.8154.112 — tree-expand-collapse-2026-12-28T01-59-56-859Z.isolation.json

#### sample-1 (2265470085986–2265470886053 µs)

- V8 profile PID 274072, sampled TID 274072, profile 0x1: n=6122, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=870, sample-weight estimate=113.6978585429598 ms.
  - self (program) (): n=798, sample-weight estimate=104.28838059457692 ms.
  - self (idle) (): n=753, sample-weight estimate=98.40745687683763 ms.
  - self getBoundingClientRect (): n=397, sample-weight estimate=51.88281590983338 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=176, sample-weight estimate=23.00094609604704 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=166, sample-weight estimate=21.69407415877164 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=93, sample-weight estimate=12.15390901666122 ms.
  - self mark (): n=91, sample-weight estimate=11.892534629206141 ms.
- GC collector MinorGC PID 274072: n=2, duration median/p90=1.941/2.234 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 274072: n=2, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_ENSURE_SWEEPING_COMPLETED PID 274072: n=1, median/p90=0.166/0.166 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 274072: n=2, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 274072: n=2, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 274072: n=2, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 274072: n=2, median/p90=0.003/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 274072: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 274072: n=2, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEPING PID 274072: n=1, median/p90=0.007/0.007 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_COMPLETE_SWEEP_ARRAY_BUFFERS PID 274072: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_MC_SWEEP PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 274072: n=2, median/p90=1.581/2.095 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 274072: n=7, median/p90=0.102/1.405 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 274072: n=1, median/p90=0.108/0.108 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=3, median/p90=0.125/0.157 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 274072: n=2, median/p90=0.037/0.064 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 274072: n=2, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 274072: n=2, median/p90=1.555/2.07 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 274072: n=2, median/p90=0.018/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 274072: n=2, median/p90=0.014/0.038 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 274072: n=2, median/p90=0.678/1.243 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 274072: n=2, median/p90=0.973/1.449 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 274072: n=2, median/p90=0.013/0.014 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 274072: n=2, median/p90=0.084/0.169 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 274072: n=2, median/p90=0.176/0.181 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 274072: n=2, median/p90=0.161/0.206 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 274072: n=2, median/p90=0.13/0.162 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=2, median/p90=0.137/0.181 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 274072: n=2, median/p90=0.003/0.003 ms (do not sum nested phases).

#### sample-2 (2265470886192–2265471686501 µs)

- V8 profile PID 274072, sampled TID 274072, profile 0x1: n=6003, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=853, sample-weight estimate=113.72040263201733 ms.
  - self (program) (): n=769, sample-weight estimate=102.52167599533567 ms.
  - self (idle) (): n=760, sample-weight estimate=101.32181242711978 ms.
  - self getBoundingClientRect (): n=409, sample-weight estimate=54.527133266699984 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=177, sample-weight estimate=23.59731684157921 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=166, sample-weight estimate=22.1308169248709 ms.
  - self measure (): n=93, sample-weight estimate=12.398590204897552 ms.
  - self mark (): n=90, sample-weight estimate=11.998635682158922 ms.
- GC collector MinorGC PID 274072: n=1, duration median/p90=2.698/2.698 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 274072: n=1, median/p90=0.008/0.008 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 274072: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 274072: n=1, median/p90=2.569/2.569 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 274072: n=3, median/p90=0.731/1.177 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=2, median/p90=0.117/0.155 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 274072: n=1, median/p90=0.045/0.045 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 274072: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 274072: n=1, median/p90=2.542/2.542 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 274072: n=1, median/p90=0.019/0.019 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 274072: n=1, median/p90=0.018/0.018 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 274072: n=2, median/p90=0.003/1.392 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 274072: n=1, median/p90=1.653/1.653 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 274072: n=1, median/p90=0.015/0.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 274072: n=1, median/p90=0.196/0.196 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 274072: n=1, median/p90=0.219/0.219 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 274072: n=1, median/p90=0.412/0.412 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 274072: n=1, median/p90=0.198/0.198 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=1, median/p90=0.17/0.17 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-3 (2265471686549–2265472486025 µs)

- V8 profile PID 274072, sampled TID 274072, profile 0x1: n=6088, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=819, sample-weight estimate=107.55105847568989 ms.
  - self (idle) (): n=809, sample-weight estimate=106.23785873850197 ms.
  - self (program) (): n=786, sample-weight estimate=103.21749934296977 ms.
  - self getBoundingClientRect (): n=415, sample-weight estimate=54.49778909329829 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=210, sample-weight estimate=27.577194480946122 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=172, sample-weight estimate=22.587035479632064 ms.
  - self createReactiveObject (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=101, sample-weight estimate=13.263317345597898 ms.
  - self mark (): n=95, sample-weight estimate=12.475397503285151 ms.
- GC collector MinorGC PID 274072: n=1, duration median/p90=2.724/2.724 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 274072: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 274072: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 274072: n=1, median/p90=2.579/2.579 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 274072: n=5, median/p90=0.031/0.98 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 274072: n=1, median/p90=0.238/0.238 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=2, median/p90=0.084/0.133 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 274072: n=1, median/p90=0.045/0.045 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 274072: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 274072: n=1, median/p90=2.551/2.551 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 274072: n=1, median/p90=0.023/0.023 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 274072: n=1, median/p90=0.021/0.021 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 274072: n=1, median/p90=0.924/0.924 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 274072: n=1, median/p90=1.162/1.162 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 274072: n=1, median/p90=0.021/0.021 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 274072: n=1, median/p90=0.216/0.216 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 274072: n=1, median/p90=0.932/0.932 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 274072: n=1, median/p90=0.19/0.19 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=1, median/p90=0.153/0.153 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-4 (2265472486078–2265473286862 µs)

- V8 profile PID 274072, sampled TID 274072, profile 0x1: n=6082, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=852, sample-weight estimate=112.17822558368957 ms.
  - self (program) (): n=803, sample-weight estimate=105.72666096678724 ms.
  - self (idle) (): n=786, sample-weight estimate=103.48836303847419 ms.
  - self getBoundingClientRect (): n=414, sample-weight estimate=54.50913778362381 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=193, sample-weight estimate=25.411264715554093 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=166, sample-weight estimate=21.85632094705689 ms.
  - self measure (): n=93, sample-weight estimate=12.244806313712594 ms.
  - self mark (): n=91, sample-weight estimate=11.981477145675765 ms.
- GC collector MinorGC PID 274072: n=1, duration median/p90=2.24/2.24 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 274072: n=1, median/p90=0.009/0.009 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 274072: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 274072: n=1, median/p90=2.107/2.107 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 274072: n=4, median/p90=0.504/0.88 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 274072: n=1, median/p90=0.229/0.229 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=1, median/p90=0.185/0.185 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 274072: n=1, median/p90=0.043/0.043 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 274072: n=1, median/p90=0.01/0.01 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 274072: n=1, median/p90=2.08/2.08 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 274072: n=1, median/p90=0.035/0.035 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 274072: n=1, median/p90=0.031/0.031 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 274072: n=1, median/p90=1.094/1.094 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 274072: n=1, median/p90=1.266/1.266 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 274072: n=1, median/p90=0.015/0.015 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 274072: n=1, median/p90=0.15/0.15 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 274072: n=1, median/p90=0.3/0.3 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 274072: n=1, median/p90=0.226/0.226 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=1, median/p90=0.185/0.185 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).

#### sample-5 (2265473286943–2265474086255 µs)

- V8 profile PID 274072, sampled TID 274072, profile 0x1: n=6063, sample-weight estimate=unavailable ms.
  - self  (http://localhost:5173/src/composables/forest/useTreeLayout.ts): n=834, sample-weight estimate=109.94989411182583 ms.
  - self (program) (): n=804, sample-weight estimate=105.99486194952993 ms.
  - self (idle) (): n=797, sample-weight estimate=105.07202111166089 ms.
  - self getBoundingClientRect (): n=431, sample-weight estimate=56.820628731651 ms.
  - self  (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=208, sample-weight estimate=27.421556325251526 ms.
  - self ownKeys (http://localhost:5173/node_modules/.vite/deps/reactivity.esm-bundler-XrkCbMrH.js?v=3ce52acf): n=170, sample-weight estimate=22.41184891967673 ms.
  - self mark (): n=91, sample-weight estimate=11.996930892297543 ms.
  - self measure (): n=90, sample-weight estimate=11.86509648688768 ms.
- GC collector MinorGC PID 274072: n=1, duration median/p90=2.645/2.645 ms.
- V8 GC phase V8.GC_HEAP_DUMP_STATISTICS PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE PID 274072: n=1, median/p90=0.006/0.006 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EPILOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.005/0.005 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_EPILOGUE PID 274072: n=1, median/p90=0.01/0.01 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_EXTERNAL_PROLOGUE PID 274072: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE PID 274072: n=1, median/p90=0.002/0.002 ms (do not sum nested phases).
- V8 GC phase V8.GC_HEAP_PROLOGUE_SAFEPOINT PID 274072: n=1, median/p90=0.003/0.003 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER PID 274072: n=1, median/p90=2.505/2.505 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_SCAVENGE_PARALLEL PID 274072: n=4, median/p90=0.32/1.416 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_BACKGROUND_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=1, median/p90=0.184/0.184 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_FREE_REMEMBERED_SET PID 274072: n=1, median/p90=0.061/0.061 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_RESIZE_NEW_SPACE PID 274072: n=1, median/p90=0.013/0.013 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE PID 274072: n=1, median/p90=2.478/2.478 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_COLLECT_OLD_TO_NEW_PAGES PID 274072: n=1, median/p90=0.024/0.024 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_FINALIZE PID 274072: n=1, median/p90=0.025/0.025 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL PID 274072: n=1, median/p90=1.455/1.455 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_PARALLEL_PHASE PID 274072: n=1, median/p90=1.668/1.668 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_RESTORE_AND_QUARANTINE_PINNED PID 274072: n=1, median/p90=0.022/0.022 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_ROOTS PID 274072: n=1, median/p90=0.186/0.186 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_IDENTIFY PID 274072: n=1, median/p90=0.233/0.233 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_SCAVENGE_WEAK_GLOBAL_HANDLES_PROCESS PID 274072: n=1, median/p90=0.234/0.234 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_COMPUTE_WEAKNESS_PARALLEL PID 274072: n=1, median/p90=0.211/0.211 ms (do not sum nested phases).
- V8 GC phase V8.GC_SCAVENGER_TRACED_HANDLES_RESET_PARALLEL PID 274072: n=1, median/p90=0.204/0.204 ms (do not sum nested phases).
- V8 GC phase V8.GC_TIME_TO_SAFEPOINT PID 274072: n=1, median/p90=0.004/0.004 ms (do not sum nested phases).


## Scenario-envelope memory counters

UpdateCounters are sampled over the scenario envelope, not assigned to individual sample windows. These are contextual memory observations, not causal CPU/GC attribution.
### chromium / keyboard-autorepeat-2026-12-28T01-52-25-022Z.json

- PID 270504: n=6877, JS heap median/p90=63997044/90987824 bytes, peak=122183536 bytes.

### chromium / keyboard-autorepeat-2026-12-28T01-54-35-519Z.json

- PID 271315: n=6788, JS heap median/p90=70236044/106917200 bytes, peak=138234608 bytes.

### chromium / keyboard-autorepeat-2026-12-28T01-55-22-145Z.json

- PID 271531: n=6844, JS heap median/p90=69952448/108328960 bytes, peak=141404152 bytes.

### chromium / keyboard-autorepeat-2026-12-28T01-57-33-148Z.json

- PID 272321: n=6865, JS heap median/p90=68152896/102462288 bytes, peak=135920300 bytes.

### chromium / tree-expand-collapse-2026-12-28T01-58-19-743Z.json

- PID 272546: n=2215, JS heap median/p90=51196928/68530220 bytes, peak=80088200 bytes.

### chromium / tree-expand-collapse-2026-12-28T01-59-01-730Z.json

- PID 273219: n=2214, JS heap median/p90=51879696/69874088 bytes, peak=81864084 bytes.

### chromium / tree-expand-collapse-2026-12-28T01-59-14-752Z.json

- PID 273404: n=2215, JS heap median/p90=52222448/69490780 bytes, peak=80219020 bytes.

### chromium / tree-expand-collapse-2026-12-28T01-59-56-859Z.json

- PID 274072: n=2214, JS heap median/p90=51996912/70244012 bytes, peak=82390436 bytes.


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

