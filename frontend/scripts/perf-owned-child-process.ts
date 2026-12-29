/**
 * scripts/perf-owned-child-process.ts
 *
 * Spawn a worker with an explicitly owned process group. Signals are routed
 * only to that group, never to the invoking command's process group or TTY.
 *
 * License: Public Domain (The Unlicense)
 */
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';

export type OwnedProcessSignal = 'SIGINT' | 'SIGTERM' | 'SIGHUP';

export interface OwnedChildExit {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
}

/**
 * The caller receives stream and lifecycle observations plus a signal
 * capability. It never receives the raw ChildProcess (and therefore cannot
 * accidentally signal an ambient process group).
 */
const ownedChildProcessCapability: unique symbol = Symbol('owned-child-process-capability');

export interface OwnedChildProcess {
  readonly [ownedChildProcessCapability]: true;
  readonly pid: number | undefined;
  readonly stdout: Readable;
  readonly stderr: Readable;
  readonly closed: Promise<OwnedChildExit>;
  onError(listener: (error: Error) => void): void;
  signal(signal: OwnedProcessSignal): void;
}

type SpawnedPipeChild = ChildProcessByStdio<null, Readable, Readable>;

function isNoSuchProcess(error: unknown): boolean {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ESRCH';
}

/**
 * Spawn the command in a new POSIX session/process group. The returned signal
 * capability can address only that process group. On Windows, where POSIX
 * process groups are unavailable, it signals only the owned child PID.
 */
export function spawnOwnedChildProcess(
  command: string,
  args: readonly string[],
  options: Readonly<{ cwd: string; env: NodeJS.ProcessEnv }>,
): OwnedChildProcess {
  const hasIsolatedProcessGroup = process.platform !== 'win32';
  const child: SpawnedPipeChild = spawn(command, [...args], {
    cwd: options.cwd,
    env: options.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: hasIsolatedProcessGroup,
  });

  let exited = false;
  const closed = new Promise<OwnedChildExit>(resolve => {
    child.once('close', (code, signal) => {
      exited = true;
      resolve({ code, signal });
    });
  });

  return Object.freeze({
    [ownedChildProcessCapability]: true as const,
    pid: child.pid,
    stdout: child.stdout,
    stderr: child.stderr,
    closed,
    onError(listener: (error: Error) => void) {
      child.once('error', listener);
    },
    signal(signal: OwnedProcessSignal) {
      const pid = child.pid;
      if (exited || pid === undefined) return;

      if (!hasIsolatedProcessGroup) {
        child.kill(signal === 'SIGHUP' ? 'SIGTERM' : signal);
        return;
      }

      if (pid === process.pid) {
        throw new Error('Refusing to signal an owned child group whose leader is the caller.');
      }

      try {
        // detached:true makes the child PID the new process-group ID.
        process.kill(-pid, signal);
      } catch (error) {
        if (isNoSuchProcess(error)) return;
        // A PID-only fallback remains confined to the owned child.
        child.kill(signal);
      }
    },
  });
}
