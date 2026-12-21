# makefun-phone-normalizer

[![make.fun bounty](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/YunobiAirdrop/makefun-phone-normalizer/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/YunobiAirdrop/makefun-phone-normalizer/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)

Entry for the make.fun "Fastest Phone Normalizer" bounty (Node.js 22).
`main.ts` is a one-line import of `main.mjs`, so Node does not pay
type-stripping cost on the whole program at every start.

`main.mjs` normalizes messy international phone numbers to E.164 (or
`INVALID`) following the bounty's exact seven-step rule and 46-calling-code
table. It makes a single pass over the input file's bytes: a byte-class
table classifies each byte, digits collect into a reused scratch array,
the first letter or `#` triggers exact extension-tail validation, and
the calling code resolves through a 1000-entry lookup table keyed by the
first three digits (code length, trunk flag, and national-length bounds
packed into one integer). Answers are written into one preallocated
buffer and flushed with a single write. No per-line strings, no regular
expressions.

Verified against the kit's public examples (4/4, including the 52,000-line
practice test) and fuzzed against an independent slow reference
implementation over 120,000 generated lines with zero mismatches.
Local whole-process timing on the practice input repeated 10x
(520,000 lines): ~261 ms median, versus ~1,042 ms for a naive
regex-per-line implementation.
