// @vitest-environment node
/**
 * Regression witnesses for headed-capture X11 display attestation.
 *
 * License: Public Domain (The Unlicense)
 */
import { describe, expect, it, vi } from 'vitest';
import {
  inspectX11Display,
  parseXrandrDisplayEvidence,
} from '../../../scripts/perf-x11-display.mjs';

const activeXrandrOutput = [
  'Screen 0: minimum 320 x 200, current 3840 x 1080, maximum 16384 x 16384',
  'eDP-1 connected primary 1920x1080+0+0 (normal left inverted right x axis y axis)',
  'HDMI-1 connected 1920x1080+1920+0 (normal left inverted right x axis y axis)',
  'DP-1 disconnected (normal left inverted right x axis y axis)',
].join('\\n');

describe('headed capture X11 display attestation', () => {
  it('admits a reachable X11 screen with active connected outputs', () => {
    expect(parseXrandrDisplayEvidence(':0', activeXrandrOutput)).toEqual({
      kind: 'admitted',
      evidence: {
        backend: 'x11',
        display: ':0',
        probe: 'xrandr --query',
        screenWidth: 3840,
        screenHeight: 1080,
        connectedOutputs: [
          { name: 'eDP-1', geometry: '1920x1080+0+0' },
          { name: 'HDMI-1', geometry: '1920x1080+1920+0' },
        ],
      },
    });
  });

  it('rejects a reachable X server without an active connected output', () => {
    const output = [
      'Screen 0: minimum 320 x 200, current 1920 x 1080, maximum 16384 x 16384',
      'DP-1 disconnected (normal left inverted right x axis y axis)',
    ].join('\\n');
    expect(parseXrandrDisplayEvidence(':0', output)).toMatchObject({
      kind: 'rejected',
      reason: expect.stringContaining('no connected display output'),
    });
  });

  it('rejects a missing DISPLAY before invoking any external command', () => {
    const commandRunner = vi.fn();
    expect(inspectX11Display({}, commandRunner)).toMatchObject({
      kind: 'rejected',
      reason: expect.stringContaining('DISPLAY is unset'),
    });
    expect(commandRunner).not.toHaveBeenCalled();
  });

  it('rejects an X11 server query failure instead of claiming headed evidence', () => {
    const commandRunner = vi.fn(() => ({
      status: 1,
      stdout: '',
      stderr: 'Authorization required',
    }));
    expect(inspectX11Display({ DISPLAY: ':7' }, commandRunner)).toMatchObject({
      kind: 'rejected',
      reason: expect.stringContaining('Authorization required'),
    });
    expect(commandRunner).toHaveBeenCalledWith(
      'xrandr',
      ['--display', ':7', '--query'],
      expect.objectContaining({ timeout: 5_000 }),
    );
  });
});
