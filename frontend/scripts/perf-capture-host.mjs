/**
 * Capture host identity used to compare browser runs on one machine.
 * The hostname contributes to a one-way fingerprint and is never serialized.
 *
 * License: Public Domain (The Unlicense)
 */
import { createHash } from 'node:crypto';
import { arch, hostname, platform, release } from 'node:os';

export function currentCaptureHostIdentity() {
  const hostName = hostname().trim().toLowerCase();
  const hostPlatform = platform();
  const kernelRelease = release();
  const architecture = arch();
  const fingerprint = createHash('sha256')
    .update([hostName, hostPlatform, kernelRelease, architecture].join('\0'), 'utf8')
    .digest('hex');

  return {
    fingerprint,
    platform: hostPlatform,
    kernelRelease,
    architecture,
  } as const;
}
