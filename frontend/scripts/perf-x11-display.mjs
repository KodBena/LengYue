/**
 * X11 display attestation for headed performance captures.
 *
 * A DISPLAY variable alone is not evidence that an X server is reachable or
 * that it has an active output. Query XRandR before collecting any workload.
 *
 * License: Public Domain (The Unlicense)
 */
import { spawnSync } from 'node:child_process';

/**
 * @typedef {{
 *   readonly backend: 'x11',
 *   readonly display: string,
 *   readonly probe: 'xrandr --query',
 *   readonly screenWidth: number,
 *   readonly screenHeight: number,
 *   readonly connectedOutputs: readonly {
 *     readonly name: string,
 *     readonly geometry: string,
 *   }[],
 * }} X11DisplayEvidence
 */

/**
 * @typedef {
 *   | { readonly kind: 'admitted', readonly evidence: X11DisplayEvidence }
 *   | { readonly kind: 'rejected', readonly reason: string }
 * } X11DisplayResult
 */

/**
 * Decode XRandR output, requiring an active output geometry rather than a
 * merely configured X server or a disconnected monitor.
 *
 * @param {string} display
 * @param {string} output
 * @returns {X11DisplayResult}
 */
export function parseXrandrDisplayEvidence(display, output) {
  if (display.trim().length === 0) {
    return { kind: 'rejected', reason: 'DISPLAY is empty.' };
  }
  const screenMatch = output.match(/^Screen 0:.*?current\s+(\d+)\s+x\s+(\d+)/mu);
  if (!screenMatch) {
    return { kind: 'rejected', reason: 'XRandR output did not report the dimensions of Screen 0.' };
  }
  const screenWidth = Number(screenMatch[1]);
  const screenHeight = Number(screenMatch[2]);
  if (
    !Number.isSafeInteger(screenWidth) || screenWidth <= 0 ||
    !Number.isSafeInteger(screenHeight) || screenHeight <= 0
  ) {
    return { kind: 'rejected', reason: 'XRandR reported invalid Screen 0 dimensions.' };
  }

  const connectedOutputs = output.split(/\r?\n/u).flatMap(line => {
    const match = line.match(/^([^\s]+)\s+connected(?:\s+primary)?\s+(\d+x\d+[-+]\d+[-+]\d+)(?:\s|$)/u);
    return match ? [{ name: match[1], geometry: match[2] }] : [];
  });
  if (connectedOutputs.length === 0) {
    return {
      kind: 'rejected',
      reason: 'XRandR reported no connected display output with an active mode.',
    };
  }
  if (connectedOutputs.some(output => {
    const dimensions = output.geometry.match(/^(\\d+)x(\\d+)/u);
    return dimensions === null ||
      Number(dimensions[1]) <= 0 ||
      Number(dimensions[2]) <= 0;
  })) {
    return { kind: 'rejected', reason: 'XRandR reported a connected output with invalid geometry.' };
  }
  return {
    kind: 'admitted',
    evidence: {
      backend: 'x11',
      display,
      probe: 'xrandr --query',
      screenWidth,
      screenHeight,
      connectedOutputs,
    },
  };
}

/**
 * Convert the subprocess outcome into an admitted or rejected display
 * attestation. This is the single boundary between process execution and
 * the trusted X11 evidence type.
 *
 * @param {string} display
 * @param {{
 *   readonly status: number | null,
 *   readonly stdout: string | Buffer,
 *   readonly stderr: string | Buffer,
 *   readonly error?: Error,
 * }} result
 * @returns {X11DisplayResult}
 */
export function decodeXrandrProbeResult(display, result) {
  if (result.error !== undefined) {
    return {
      kind: 'rejected',
      reason: 'Could not query the X11 display with xrandr: ' + result.error.message,
    };
  }
  if (result.status !== 0) {
    const stderr = String(result.stderr).trim();
    return {
      kind: 'rejected',
      reason: 'XRandR could not access DISPLAY=' + display +
        (stderr.length > 0 ? ': ' + stderr : '.'),
    };
  }
  return parseXrandrDisplayEvidence(display, String(result.stdout));
}

/**
 * Verify that a real X11 server is reachable and exposes an active output.
 *
 * @param {NodeJS.ProcessEnv} environment
 * @returns {X11DisplayResult}
 */
export function inspectX11Display(environment = process.env) {
  if (process.platform !== 'linux') {
    return { kind: 'rejected', reason: 'X11 display attestation is supported only on Linux.' };
  }
  const display = environment.DISPLAY?.trim() ?? '';
  if (display.length === 0) {
    return { kind: 'rejected', reason: 'DISPLAY is unset; headed capture requires an X11 display.' };
  }
  const result = spawnSync(
    'xrandr',
    ['--display', display, '--query'],
    {
      encoding: 'utf8',
      env: environment,
      timeout: 5_000,
      windowsHide: true,
    },
  );
  return decodeXrandrProbeResult(display, result);
}
