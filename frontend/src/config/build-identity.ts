/**
 * src/config/build-identity.ts
 *
 * Typed accessor for Vite's build-time Git identity injection. This module
 * performs no runtime Git lookup; the value is replaced at bundle time.
 *
 * License: Public Domain (The Unlicense)
 */

import type { BuildIdentity } from '../types/build-identity';

declare const __LENGYUE_BUILD_IDENTITY__: BuildIdentity;

export const BUILD_IDENTITY: BuildIdentity = __LENGYUE_BUILD_IDENTITY__;
