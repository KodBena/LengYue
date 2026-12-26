/**
 * src/lib/utf8-byte-length.ts
 *
 * Exact UTF-8 byte length for a JavaScript string without allocating a
 * second body-sized encoded buffer. Used by both request-boundary checks
 * and conservative request planning so their byte unit has one definition.
 *
 * License: Public Domain (The Unlicense)
 */

export function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index += 1;
      } else {
        // TextEncoder replaces an unpaired surrogate with U+FFFD.
        bytes += 3;
      }
    } else {
      // Includes an unpaired low surrogate, also replaced with U+FFFD.
      bytes += 3;
    }
  }
  return bytes;
}
