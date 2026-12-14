# Merge guard probes on GitHub

Each probe ran `bun .github/scripts/commits/merge-pr.ts <pr-number>` against a real pull request. `main` stayed
at `fba49b29a265a7dd1c9cda2cb18d38f2315448a7` after every refusal. The probe pull requests (120, 121 and 122)
were closed without merging.

| Case | Pull request | Script output | Exit |
| --- | --- | --- | --- |
| Not mergeable | 120 (conflicts with `main`) | `PR #120 is CONFLICTING; expected MERGEABLE` | 1 |
| Run still running | 121 | `CI run 49290641607 for current head 80678af0d19745c31ef65118770865d99cd0da99 is in_progress; expected completed` | 1 |
| Run failed | 121 (invalid subject; commitlint names `80678af0d19745c31ef65118770865d99cd0da99`) | `CI run 49290641607 for current head 80678af0d19745c31ef65118770865d99cd0da99 concluded failure; expected success` | 1 |
| Green run only for the previous head, read while GitHub still reported it | 122 | `merge refused for PR #122 at 9955759be1530a4eca8cec31a8cd51c639e3cb36: GraphQL: Head branch was modified.` | 1 |
| Green run only for the previous head | 122 | `CI run 49291565643 for current head 5ca51bd97cc09ee52bf33d8f290773813deb0d53 is in_progress; expected completed` | 1 |
| Run missing (head pushed with `[skip ci]`) | 122 | `no pull request CI run for current head ec23e2102d2158a3fb75edddaddb8ea9b6b2fc9c` | 1 |

The third and fourth rows show the two guards: the script checks the head GitHub reports, and
`--match-head-commit` makes GitHub refuse the merge when the head moved after that check.

Pull request 117 itself was checked `MERGEABLE` at `cd25b7eb61a47f8ffdc86537b4f214c93a1e34ad` with run 49291191244
`completed success` for that SHA. This file is the late push after that check.
