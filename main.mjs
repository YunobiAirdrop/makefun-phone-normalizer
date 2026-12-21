// Fastest phone normalizer: one pass over the input bytes, no per-line
// strings or regular expressions. main.ts only imports this file so Node
// does not pay type-stripping cost on the whole program at every start.
// Everything runs inside main() so the hot loop works on locals.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

function main() {
  // Calling-code table: [code, has trunk 0, min national length, max
  // national length]. Every row's lengths are contiguous except 234
  // (8 and 10).
  const ROWS = [
    [1, 0, 10, 10],
    [20, 1, 8, 10], [27, 1, 9, 9],
    [30, 0, 10, 10], [31, 1, 9, 9], [32, 1, 8, 9], [33, 1, 9, 9],
    [34, 0, 9, 9], [39, 0, 6, 11],
    [40, 1, 9, 9], [41, 1, 9, 9], [44, 1, 9, 10], [45, 0, 8, 8],
    [46, 1, 7, 9], [47, 0, 8, 8], [48, 0, 9, 9], [49, 1, 6, 11],
    [51, 1, 8, 9], [52, 0, 10, 10], [55, 1, 10, 11], [56, 0, 9, 9],
    [60, 1, 8, 10], [61, 1, 9, 9], [64, 1, 8, 10], [65, 0, 8, 8],
    [66, 1, 8, 9],
    [81, 1, 9, 10], [82, 1, 8, 10], [84, 1, 9, 10], [86, 1, 10, 11],
    [90, 1, 10, 10], [91, 1, 10, 10], [92, 1, 9, 10], [94, 1, 9, 9],
    [212, 1, 9, 9], [234, 1, 8, 10], [254, 1, 9, 9],
    [351, 0, 9, 9], [353, 1, 7, 9], [380, 1, 9, 9], [420, 0, 9, 9],
    [852, 0, 8, 8], [886, 1, 8, 9],
    [966, 1, 9, 9], [971, 1, 8, 9], [972, 1, 8, 9],
  ];

  // Lookup by the first three digits (zero-padded). Each code fills its
  // whole range, so one read gives: code length (bits 0-1), trunk flag
  // (bit 2), Italy flag (bit 3), +1 flag (bit 4), Nigeria gap flag
  // (bit 5), min length (bits 6-9), max length (bits 10-13).
  // 0 = no such code.
  const INFO = new Int32Array(1000);
  for (const [code, trunk, lo, hi] of ROWS) {
    const codeLen = code >= 100 ? 3 : code >= 10 ? 2 : 1;
    const info = codeLen | (trunk << 2) | ((code === 39 ? 1 : 0) << 3) |
      ((code === 1 ? 1 : 0) << 4) | ((code === 234 ? 1 : 0) << 5) |
      (lo << 6) | (hi << 10);
    const span = codeLen === 3 ? 1 : codeLen === 2 ? 10 : 100;
    const base = code * span;
    for (let k = 0; k < span; k++) INFO[base + k] = info;
  }

  // Byte classes: 0 invalid, 1 digit, 2 noise, 3 plus, 4 letter or '#',
  // 5 line feed, 6 carriage return.
  const CLS = new Uint8Array(128);
  for (let c = 48; c <= 57; c++) CLS[c] = 1;
  for (const c of [32, 9, 45, 46, 47, 40, 41]) CLS[c] = 2;
  CLS[43] = 3;
  for (let c = 65; c <= 90; c++) CLS[c] = 4;
  for (let c = 97; c <= 122; c++) CLS[c] = 4;
  CLS[35] = 4;
  CLS[10] = 5;
  CLS[13] = 6;

  // Validate an extension tail starting at buf[i] (a letter or '#').
  // Markers: x, ext, ext., extension, # (letters any case), then blanks,
  // 1-6 digits, blanks, end of line. Returns the index of the line's LF
  // (or buf.length at end of file) when valid, -1 when not.
  function extensionEnd(buf, i, n) {
    const c = buf[i] | 32; // fold letter case ('#' = 35 stays 35)
    if (c === 35 || c === 120) { // # or x
      i++;
    } else if (c === 101) { // e: ext, ext. or extension
      if (i + 2 >= n || (buf[i + 1] | 32) !== 120 || (buf[i + 2] | 32) !== 116) return -1;
      if (i + 8 < n &&
          (buf[i + 3] | 32) === 101 && (buf[i + 4] | 32) === 110 &&
          (buf[i + 5] | 32) === 115 && (buf[i + 6] | 32) === 105 &&
          (buf[i + 7] | 32) === 111 && (buf[i + 8] | 32) === 110) {
        i += 9; // extension
      } else {
        i += 3; // ext
        if (i < n && buf[i] === 46) i++; // optional dot
      }
    } else {
      return -1;
    }
    while (i < n && (buf[i] === 32 || buf[i] === 9)) i++;
    let count = 0;
    while (i < n && buf[i] >= 48 && buf[i] <= 57) { i++; count++; }
    if (count < 1 || count > 6) return -1;
    while (i < n && (buf[i] === 32 || buf[i] === 9)) i++;
    if (i === n || buf[i] === 10) return i;
    if (buf[i] === 13 && (i + 1 === n || buf[i + 1] === 10)) return i + 1;
    return -1;
  }

  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
  const buf = readFileSync(inDir + '/' + name);
  const n = buf.length;

  let out = Buffer.allocUnsafe(n + 65536);
  let op = 0;
  const digits = new Uint8Array(64); // digit bytes of the current line
  let pos = 0;

  while (pos < n) {
    if (op + 32 > out.length) {
      const bigger = Buffer.allocUnsafe(out.length * 2);
      out.copy(bigger, 0, 0, op);
      out = bigger;
    }
    let dc = 0; // digit count
    let plus = 0;
    let bad = 0;
    let i = pos;
    // Scan the number part of one line. A line holds at most 64
    // characters, so dc never overruns the scratch array, and an
    // over-long digit run is rejected by the length checks below.
    for (;;) {
      if (i >= n) break;
      const c = buf[i];
      const cls = c < 128 ? CLS[c] : 0;
      if (cls === 1) { // digit
        digits[dc++] = c;
        i++;
      } else if (cls === 2) { // noise
        i++;
      } else if (cls === 5) { // LF: line over
        break;
      } else if (cls === 3) { // +
        if (plus || dc > 0) { bad = 1; break; }
        plus = 1;
        i++;
      } else if (cls === 4) { // letter or #: extension tail decides
        const end = extensionEnd(buf, i, n);
        if (end === -1) bad = 1;
        else i = end;
        break;
      } else if (cls === 6 && (i + 1 === n || buf[i + 1] === 10)) {
        i++; // CR of a CR LF ending (or a trailing CR): line over
        break;
      } else {
        bad = 1;
        break;
      }
    }
    // Skip whatever is left of the line (only after an early break).
    if (i < n && buf[i] !== 10) {
      const nl = buf.indexOf(10, i);
      i = nl === -1 ? n : nl;
    }
    pos = i + 1; // first byte of the next line (may pass n at end of file)

    // Decide the answer from digits[0..dc) and plus (steps 3-7).
    let s = 0; // index of the calling code in digits; -1 = North American
    if (!bad && dc > 0 && !plus) {
      if (digits[0] === 48 && dc >= 2 && digits[1] === 48) s = 2; // 00
      else if (digits[0] === 48 && dc >= 3 && digits[1] === 49 && digits[2] === 49) s = 3; // 011
      else if (digits[0] === 48) bad = 1; // trunk 0, no country named
      else if (dc === 10 && digits[0] >= 50) s = -1; // North American
    }
    if (bad || dc === 0) {
      out[op] = 73; out[op + 1] = 78; out[op + 2] = 86; out[op + 3] = 65;
      out[op + 4] = 76; out[op + 5] = 73; out[op + 6] = 68; out[op + 7] = 10;
      op += 8;
      continue;
    }
    if (s === -1) {
      out[op++] = 43;
      out[op++] = 49;
      for (let k = 0; k < 10; k++) out[op++] = digits[k];
      out[op++] = 10;
      continue;
    }
    const rem = dc - s;
    const info = rem === 0 ? 0 : INFO[(digits[s] - 48) * 100 +
      (rem > 1 ? (digits[s + 1] - 48) * 10 : 0) +
      (rem > 2 ? digits[s + 2] - 48 : 0)];
    const codeLen = info & 3;
    let natStart = s + codeLen;
    let natLen = dc - natStart;
    if (info !== 0 && (info & 4) !== 0 && natLen > 0 && digits[natStart] === 48) {
      natStart++; // drop exactly one trunk 0
      natLen--;
    }
    if (info === 0 || natLen < ((info >> 6) & 15) || natLen > (info >> 10) ||
        ((info & 32) !== 0 && natLen === 9) ||
        (digits[natStart] === 48 && (info & 8) === 0) ||
        ((info & 16) !== 0 && digits[natStart] < 50)) {
      out[op] = 73; out[op + 1] = 78; out[op + 2] = 86; out[op + 3] = 65;
      out[op + 4] = 76; out[op + 5] = 73; out[op + 6] = 68; out[op + 7] = 10;
      op += 8;
      continue;
    }
    out[op++] = 43; // +
    for (let k = s; k < s + codeLen; k++) out[op++] = digits[k];
    for (let k = natStart; k < dc; k++) out[op++] = digits[k];
    out[op++] = 10;
  }

  writeFileSync(outDir + '/' + name.slice(0, -3) + '.out', out.subarray(0, op));
}

main();
