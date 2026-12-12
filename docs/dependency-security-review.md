# Dependency security review — 2026-12-12

Baseline: branch head `604b0096e787c37f4c306061cbbc8c361def6b45`. npm audit counted **19 affected packages**, not 19 distinct CVEs; inherited findings can count dependent packages too. Full inventory was captured in [CI run 48949345858](https://github.com/princepawaiya/nyaya-ui/actions/runs/48949345858).

| Dependency scope | Critical | High | Moderate | Low | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Production tree (`--omit=dev`) before | 1 | 4 | 1 | 0 | 6 |
| Development-only before | 1 | 4 | 7 | 1 | 13 |
| All dependencies before | 2 | 8 | 8 | 1 | 19 |
| Production tree after | 0 | 0 | 0 | 0 | 0 |
| All dependencies after | 0 | 0 | 0 | 0 | 0 |

The reviewed candidate passed full TypeScript, unit/security, isolated MariaDB and production build checks in [CI run 48949590753](https://github.com/princepawaiya/nyaya-ui/actions/runs/48949590753). Both all-dependency and production-only registry audits returned zero. These are npm advisory results at the audit time, not proof that every possible security issue is absent. Final CI repeats the audits against the committed lockfile and fails on any finding or unavailable audit service.

## Production dependencies

This classification is install-tree membership, not a claim that every vulnerable code path is reachable. Next.js is direct; the other five are transitive. Some production-tree packages perform build or image-processing work.

| Package | Before → after | Baseline severity | Findings |
| --- | --- | --- | --- |
| `baseline-browser-mapping` | 2.10.24 → 2.11.44 | moderate | [GHSA-w5vr-8v7q-w6rv](https://github.com/advisories/GHSA-w5vr-8v7q-w6rv) |
| `nanoid` | 3.3.11 → 3.3.20 | high | [GHSA-28wg-ghj8-5hjv](https://github.com/advisories/GHSA-28wg-ghj8-5hjv), [GHSA-2v37-7h3g-55p8](https://github.com/advisories/GHSA-2v37-7h3g-55p8), [GHSA-xwg4-73v4-xw9w](https://github.com/advisories/GHSA-xwg4-73v4-xw9w) |
| `next` | 16.2.4 → 16.5.1 | critical | [GHSA-8h8q-6873-q5fj](https://github.com/advisories/GHSA-8h8q-6873-q5fj), [GHSA-3g8h-86w9-wvmq](https://github.com/advisories/GHSA-3g8h-86w9-wvmq), [GHSA-ffhc-5mcf-pf4q](https://github.com/advisories/GHSA-ffhc-5mcf-pf4q), [GHSA-vfv6-92ff-j949](https://github.com/advisories/GHSA-vfv6-92ff-j949), [GHSA-gx5p-jg67-6x7h](https://github.com/advisories/GHSA-gx5p-jg67-6x7h), [GHSA-mg66-mrh9-m8jx](https://github.com/advisories/GHSA-mg66-mrh9-m8jx), [GHSA-h64f-5h5j-jqjh](https://github.com/advisories/GHSA-h64f-5h5j-jqjh), [GHSA-c4j6-fc7j-m34r](https://github.com/advisories/GHSA-c4j6-fc7j-m34r), [GHSA-492v-c6pp-mqqv](https://github.com/advisories/GHSA-492v-c6pp-mqqv), [GHSA-wfc6-r584-vfw7](https://github.com/advisories/GHSA-wfc6-r584-vfw7), [GHSA-267c-6grr-h53f](https://github.com/advisories/GHSA-267c-6grr-h53f), [GHSA-36qx-fr4f-26g5](https://github.com/advisories/GHSA-36qx-fr4f-26g5), [GHSA-6gpp-xcg3-4w24](https://github.com/advisories/GHSA-6gpp-xcg3-4w24), [GHSA-m99w-x7hq-7vfj](https://github.com/advisories/GHSA-m99w-x7hq-7vfj), [GHSA-89xv-2m56-2m9x](https://github.com/advisories/GHSA-89xv-2m56-2m9x), [GHSA-68g3-v927-f742](https://github.com/advisories/GHSA-68g3-v927-f742), [GHSA-4633-3j49-mh5q](https://github.com/advisories/GHSA-4633-3j49-mh5q), [GHSA-4c39-4ccg-62r3](https://github.com/advisories/GHSA-4c39-4ccg-62r3), [GHSA-p9j2-gv94-2wf4](https://github.com/advisories/GHSA-p9j2-gv94-2wf4), [GHSA-q8wf-6r8g-63ch](https://github.com/advisories/GHSA-q8wf-6r8g-63ch), [GHSA-955p-x3mx-jcvp](https://github.com/advisories/GHSA-955p-x3mx-jcvp), [GHSA-p293-qw3h-jr36](https://github.com/advisories/GHSA-p293-qw3h-jr36), [GHSA-2xp9-vwfh-vxw4](https://github.com/advisories/GHSA-2xp9-vwfh-vxw4), [GHSA-vcvr-r3jv-pc5j](https://github.com/advisories/GHSA-vcvr-r3jv-pc5j), [GHSA-4jqv-mc3x-m676](https://github.com/advisories/GHSA-4jqv-mc3x-m676), [GHSA-39w2-rjm5-chcv](https://github.com/advisories/GHSA-39w2-rjm5-chcv), [GHSA-f87g-xv8r-7p7x](https://github.com/advisories/GHSA-f87g-xv8r-7p7x), [GHSA-mcj8-r9mp-w47p](https://github.com/advisories/GHSA-mcj8-r9mp-w47p), [GHSA-cjq9-62q9-8jv4](https://github.com/advisories/GHSA-cjq9-62q9-8jv4), [GHSA-2464-fhr4-w9xw](https://github.com/advisories/GHSA-2464-fhr4-w9xw), [GHSA-p3m5-59mp-jv5r](https://github.com/advisories/GHSA-p3m5-59mp-jv5r), [GHSA-673q-mjm6-r5xr](https://github.com/advisories/GHSA-673q-mjm6-r5xr), [GHSA-26hh-7cqf-hhc6](https://github.com/advisories/GHSA-26hh-7cqf-hhc6), [GHSA-vc7v-qv4w-wrv8](https://github.com/advisories/GHSA-vc7v-qv4w-wrv8), [GHSA-7qx7-33qx-rqx2](https://github.com/advisories/GHSA-7qx7-33qx-rqx2), [GHSA-f3mh-rxg3-f5g2](https://github.com/advisories/GHSA-f3mh-rxg3-f5g2), [GHSA-pc58-hwjq-p385](https://github.com/advisories/GHSA-pc58-hwjq-p385), [GHSA-rhh4-g77r-r9qj](https://github.com/advisories/GHSA-rhh4-g77r-r9qj) |
| `postcss` | 8.4.31, 8.5.12 → 8.5.23 | high | [GHSA-qx2v-qp2m-jg93](https://github.com/advisories/GHSA-qx2v-qp2m-jg93), [GHSA-6g55-p6wh-862q](https://github.com/advisories/GHSA-6g55-p6wh-862q), [GHSA-fxqj-rqcc-2cmp](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp), [GHSA-r28c-9q8g-f849](https://github.com/advisories/GHSA-r28c-9q8g-f849) |
| `sharp` | 0.34.5 → 0.35.6 | high | [GHSA-f88m-g3jw-g9cj](https://github.com/advisories/GHSA-f88m-g3jw-g9cj), [GHSA-rgj7-g3m4-5g8c](https://github.com/advisories/GHSA-rgj7-g3m4-5g8c), [GHSA-wq5f-xc86-pv6w](https://github.com/advisories/GHSA-wq5f-xc86-pv6w) |
| `source-map-js` | 1.2.1 → 1.3.0 | high | [GHSA-68fv-2mgg-jv7q](https://github.com/advisories/GHSA-68fv-2mgg-jv7q) |

## Development-only dependencies

These are lint/build dependencies, absent from `npm audit --omit=dev`. They still matter to developers and build infrastructure.

| Package | Before → after | Baseline severity | Findings |
| --- | --- | --- | --- |
| `@babel/core` | 7.29.0 → 7.29.19 | low | [GHSA-4x5r-pxfx-6jf8](https://github.com/advisories/GHSA-4x5r-pxfx-6jf8) |
| `@typescript-eslint/eslint-plugin` | 8.59.1 → 8.75.0 | moderate | Inherited through `@typescript-eslint/type-utils`, `@typescript-eslint/utils` |
| `@typescript-eslint/parser` | 8.59.1 → 8.75.0 | moderate | Inherited through `@typescript-eslint/typescript-estree` |
| `@typescript-eslint/type-utils` | 8.59.1 → 8.75.0 | moderate | Inherited through `@typescript-eslint/typescript-estree`, `@typescript-eslint/utils` |
| `@typescript-eslint/typescript-estree` | 8.59.1 → 8.75.0 | moderate | Inherited through `minimatch` |
| `@typescript-eslint/utils` | 8.59.1 → 8.75.0 | moderate | Inherited through `@typescript-eslint/typescript-estree` |
| `brace-expansion` | 1.1.14, 5.0.5 → 1.1.22, 5.1.4 | high | [GHSA-jxxr-4gwj-5jf2](https://github.com/advisories/GHSA-jxxr-4gwj-5jf2), [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp), [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg), [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895), [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr), [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7), [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) |
| `browserslist` | 4.28.2 → 4.29.6 | high | [GHSA-c83g-rgw3-j3cx](https://github.com/advisories/GHSA-c83g-rgw3-j3cx), [GHSA-73wf-gq98-2v4g](https://github.com/advisories/GHSA-73wf-gq98-2v4g) |
| `cross-spawn` | 7.0.6 → 7.1.2 | critical | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f) |
| `js-yaml` | 4.1.1 → 4.3.3 | high | [GHSA-h67p-54hq-rp68](https://github.com/advisories/GHSA-h67p-54hq-rp68), [GHSA-52cp-r559-cp3m](https://github.com/advisories/GHSA-52cp-r559-cp3m), [GHSA-5p4m-2wfm-xmqj](https://github.com/advisories/GHSA-5p4m-2wfm-xmqj), [GHSA-2883-xcg3-v3hh](https://github.com/advisories/GHSA-2883-xcg3-v3hh) |
| `minimatch` | 10.2.5 → 11.0.12, 3.1.5 | moderate | [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| `typescript-eslint` | 8.59.1 → 8.75.0 | moderate | Inherited through `@typescript-eslint/eslint-plugin`, `@typescript-eslint/parser`, `@typescript-eslint/typescript-estree`, `@typescript-eslint/utils` |
| `zod` | 4.4.1 → 4.6.7 | high | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |

## Remediation decisions

- Pin **Next.js 16.5.1** and matching **eslint-config-next 16.5.1**, staying on major version 16. The baseline 16.2.4 is affected by multiple server-side DoS, request/response isolation, authorization-bypass and critical image/cache execution advisories. Later advisories cover versions through 16.4.4, so merely moving to an early 16.2 patch would leave known findings. [16.5.1 release](https://github.com/vercel/next.js/releases/tag/v16.5.1).
- Resolve patched PostCSS and Sharp through the supported Next.js dependency graph. Do not force incompatible overrides under the old framework. Native image packages and Next.js companion binaries necessarily change with these updates.
- Update the named vulnerable transitive packages with `npm update --package-lock-only --ignore-scripts`, respecting their parent ranges. Updating typescript-eslint within major 8 brings its supported minimatch major 11 dependency; this is not an arbitrary minimatch override under the old parser. Babel remains major 7; cross-spawn major 7; PostCSS major 8; nanoid major 3; Zod major 4.
- The cross-spawn critical advisory concerns Windows shell command injection. Hostinger/CI use Linux, reducing that specific runtime exposure, but the development tree was patched rather than dismissed. Next.js also has non-Windows critical advisories.
- `npm audit fix --force` was not used. No overrides, new application libraries, application source changes, database migrations, question changes, design changes or examination configuration changes are part of dependency remediation. React, React DOM, PDF library, MySQL driver and other direct package versions remain unchanged.
- Temporary CI resolution was removed. Reproducible installs now use the reviewed lockfile with `npm ci`; normal CI never updates dependencies. Registry audit checks and the existing security behavior tests are complementary.

## Operational follow-up

Use the [private Hostinger timeout runbook](hostinger-assessment-cron.md). The schedule and credential file were prepared as instructions, not installed. Production examination flags were not changed. Before any later examination activation, verify deployment of the tested commit, the compiled worker artifact, private file permissions, disabled-gate smoke execution, and staging timeout behavior. No production data was used by these tests.
