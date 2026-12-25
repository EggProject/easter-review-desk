# Exceptions of the package check

The check `bun-audit` compares every package that a tracked lockfile names with the published
vulnerabilities. It is red when one of them has the severity high or critical. The problems below are
known and still there. Each one has an exception, so it does not stop a pull request.

An exception repairs nothing. These problems need attention: look at them again from time to time, and
remove each exception as soon as its problem is gone. Only the owner may allow a new one.

## Known problems

All of them are in development tools, and none of the packages is part of the product. An exception
counts for one advisory in `bun.lock`. No exception covers a whole package or a severity, so a new
problem of the same package makes the check red.

| Advisory | Package | Brought in by | Affected versions | Added |
| --- | --- | --- | --- | --- |
| [GHSA-25mm-r35j-6hgm](https://github.com/advisories/GHSA-25mm-r35j-6hgm) | `tar` | `semantic-release`, through `npm` | `>=7.5.22 <8.0.0` | 2026-12-25 |
| [GHSA-343g-5v7x-x325](https://github.com/advisories/GHSA-343g-5v7x-x325) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-3wwj-8j6r-q339](https://github.com/advisories/GHSA-3wwj-8j6r-q339) | `tar` | `semantic-release`, through `npm` | `>=7.5.5 <8.0.0` | 2026-12-25 |
| [GHSA-4pf9-5fpx-xmr6](https://github.com/advisories/GHSA-4pf9-5fpx-xmr6) | `tar` | `semantic-release`, through `npm` | `>=7.5.5 <8.0.0` | 2026-12-25 |
| [GHSA-5qxq-cgm8-6j7r](https://github.com/advisories/GHSA-5qxq-cgm8-6j7r) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-6wwr-g865-f46r](https://github.com/advisories/GHSA-6wwr-g865-f46r) | `tar` | `semantic-release`, through `npm` | `>=7.5.22 <8.0.0` | 2026-12-25 |
| [GHSA-72fp-85cc-g945](https://github.com/advisories/GHSA-72fp-85cc-g945) | `tar` | `semantic-release`, through `npm` | `>=7.5.22 <8.0.0` | 2026-12-25 |
| [GHSA-7c32-79xj-j3jp](https://github.com/advisories/GHSA-7c32-79xj-j3jp) | `tar` | `semantic-release`, through `npm` | `<8.0.2` | 2026-12-25 |
| [GHSA-9239-v992-p74f](https://github.com/advisories/GHSA-9239-v992-p74f) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-98v3-7xjr-fg83](https://github.com/advisories/GHSA-98v3-7xjr-fg83) | `tar` | `semantic-release`, through `npm` | `>=7.5.22 <8.0.0` | 2026-12-25 |
| [GHSA-9hmx-4f52-v64x](https://github.com/advisories/GHSA-9hmx-4f52-v64x) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-ffhw-4r4q-5cwv](https://github.com/advisories/GHSA-ffhw-4r4q-5cwv) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-gvrf-jx37-rjv5](https://github.com/advisories/GHSA-gvrf-jx37-rjv5) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-hqgx-p3r3-2cfg](https://github.com/advisories/GHSA-hqgx-p3r3-2cfg) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-jmj2-9c5q-vw73](https://github.com/advisories/GHSA-jmj2-9c5q-vw73) | `tar` | `semantic-release`, through `npm` | `>=7.5.5 <8.0.0` | 2026-12-25 |
| [GHSA-mhqm-9wj8-w7r4](https://github.com/advisories/GHSA-mhqm-9wj8-w7r4) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-mpg7-vg3p-wc3m](https://github.com/advisories/GHSA-mpg7-vg3p-wc3m) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-qv2w-fc3h-pm27](https://github.com/advisories/GHSA-qv2w-fc3h-pm27) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-rgjp-p5j7-w36x](https://github.com/advisories/GHSA-rgjp-p5j7-w36x) | `tar` | `semantic-release`, through `npm` | `>=7.5.0 <8.0.0` | 2026-12-25 |
| [GHSA-wpwg-r92p-fjjh](https://github.com/advisories/GHSA-wpwg-r92p-fjjh) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-xm6h-2993-3ch9](https://github.com/advisories/GHSA-xm6h-2993-3ch9) | `tar` | `semantic-release`, through `npm` | `<8.0.0` | 2026-12-25 |
| [GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) | `domutils` | `wxt`, through `linkedom` | `>=1.3.0 <=4.0.2` | 2026-12-25 |
| [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr) | `domutils` | `wxt`, through `linkedom` | `>=2.8.0 <=4.0.2` | 2026-12-25 |
| [GHSA-fc4x-77cm-c82f](https://github.com/advisories/GHSA-fc4x-77cm-c82f) | `promzard` | `semantic-release`, through `npm` | `<=4.0.0` | 2026-12-25 |

The check reads the exceptions from `audit.exceptions` in
[the CI settings](../../.github/scripts/config.json). A test compares that list with this table.

## Review

1. Run `bun audit --audit-level=high` at the root of the repository. Without the exceptions it lists
   every problem that is still there. The output of the check also names each exception that is not
   needed any more.
2. Look for a new version of `semantic-release` and of `wxt` that brings the repaired packages, and
   update to it.
3. Remove the exception of a problem that is gone from `audit.exceptions` in the CI settings and its
   row from the table above.

## The excluded folder

The check leaves out one lockfile, `docs/prototype/package-lock.json`, which the setting
`audit.excludedLockFiles` names by its exact path. The folder `docs/prototype` is an earlier reference
and documentation, and its packages do not get into the product. The output of the check names the
skipped file each time.

A problem in a package of that folder therefore stops no pull request, although its packages run on a
computer that installs them and in the CI when the folder changes. Check it by hand in that folder:

```sh
npm audit --package-lock-only
```
