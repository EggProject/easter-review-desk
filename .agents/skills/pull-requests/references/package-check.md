# A red check `bun-audit`

The check compares every package of every lockfile that Git tracks with the published vulnerabilities, and installs nothing. It leaves out only the lockfiles that `audit.excludedLockFiles` in `.github/scripts/config.json` names, and says so in its report. It is repaired, never switched off.

## Contents

- [Read the report](#read-the-report)
- [Something was not checked](#something-was-not-checked)
- [Lines about npm packages](#lines-about-npm-packages)
- [A known vulnerability](#a-known-vulnerability)
- [Exceptions](#exceptions)

## Read the report

```mermaid
flowchart TD
    A["The check bun-audit is red"] --> R["Run it on the computer"]
    R --> B{"Exit code?"}
    B -->|"0"| K["Run the job again"]
    B -->|"1"| C{"Can a new run remove the reason?"}
    C -->|yes| K
    C -->|no| M["Repair what the reason names"]
    B -->|"3"| D["Repair the vulnerability: a new version, else another package"]
    K --> Z{"Is the check green?"}
    M --> Z
    D --> Z
    Z -->|yes| H(["Done"])
    Z -->|"no, something can still be repaired"| R
    Z -->|"no, nothing helps"| O(["Report to the owner, who alone allows an exception"])
```

This command gives the same report as the check:

```bash
mise exec -- node .github/scripts/audit/run.mts
```

Behind a proxy, set `NODE_USE_ENV_PROXY=1`: without it [Node.js does not read the proxy variables](https://nodejs.org/api/cli.html#node_use_env_proxy1).

| Exit code | The report ends with | Meaning |
| --- | --- | --- |
| 0 | no `FAILED:` line | nothing blocks |
| 3 | `FAILED: a package has a known vulnerability of the severity high or critical.` | a severity that is high, critical or unknown |
| 1 | `FAILED: a lockfile could not be checked. The reason stands above.` | something was not checked. It wins over 3, so the report can name a vulnerability too: repair both |

An error without a `FAILED:` line also ends with 1: the check stopped before it read a lockfile.

## Something was not checked

The line `<lockfile>: NOT CHECKED` is followed by the reason. A new run can remove these reasons, and so can it when the job was stopped or a step before the check failed:

- `bun audit gave no report`, `bun audit did not report the vulnerable package`, `npm audit did not report the vulnerable package` or `bun audit has a finding that its report does not show`.
- `The registry gave no usable answer`, `The registry gave npm no usable answer` or `The registry answers`. When the same question fails again, open its address: the package may no longer exist.
- `npm cannot get what <place> asks for`. When the cause says that fetching a type has been `disabled`, a new run does not help: the place asks for a repository (`git`), a web address (`remote`) or an archive (`file`). Ask for a version of the registry there.

Every other reason names what to repair:

| The reason | Repair |
| --- | --- |
| `The setting audit.<setting> names what is no tracked lockfile` | correct the setting |
| `This check reads only the lockfiles of npm and the text lockfile of Bun.` | replace that lockfile with `bun.lock` or `package-lock.json` |
| `Git tracks no lockfile.` | add the lockfile to Git |
| `bun audit asks no registry about these packages of <file>` | ask for a version of the registry in place of the repository, the web address or the archive |
| `Git has no file <path>, or a symbolic link stands in its path.` | put an ordinary file there and `git add` it |
| `Git has only the address of these repositories` | remove each submodule with `git rm <path>`, and use what it holds as a package of the registry |
| `No lockfile names what Git has in the folders of npm` | `git rm -r --cached <folder>`, and let the `package.json` ask the registry for the package |
| `An attribute of Git can change the content of these files` | take the attribute that it names off these files in `.gitattributes` |
| `Another computer can take these paths for others` | rename them: a path has only the letters A to Z, digits and `. _ - + @ ( ) [ ]`, no name in it ends with a period, two paths differ in more than the case of letters, and the files that decide an installation are written in their usual case |
| `The file <file> is not JSON`, `has no fields` or `npm cannot read the package.json` | repair that file |
| `The folder has the file .npmrc.` | delete that file |
| `The lockfile has to have the version 3` | delete a field that npm does not write, and run `npm install --package-lock-only --ignore-scripts --lockfile-version=3` in its folder |
| `These workspaces are not the path of a folder` | name each folder in the field `workspaces`, such as `packages/plugin`, without a pattern, and let npm write the lockfile again |
| `npm does not read the lockfiles of these workspaces` | delete the lockfile in that folder: the one of the project counts |
| `It installs nothing for these entries` | delete the entries, make the folder one that npm installs into, and let npm write the lockfile again |
| `npm cannot work out what it installs` | `npm install --package-lock-only --ignore-scripts` in the folder of the lockfile prints what does not fit together |
| `in another form than this check knows`, `npm writes no entry`, `The lockfile has no list of packages in the form that this check knows`, `npm does not say where it is installed` or `does not know all options` | run the check through `mise`, with the pinned versions of Node.js and Bun; when the reason stays, the check needs a repair |
| `Git does not list the files` or `Git does not state the attributes` | repair the checkout that the message describes |

"Let npm write the lockfile again" means `npm install --package-lock-only --ignore-scripts` in the folder of the lockfile.

## Lines about npm packages

`npm audit cannot judge these packages` is followed by one line for each cause. One cause can give several lines, and the lines about what npm installs appear only after every entry is right. Begin with a line `it brings other packages with it`: for one of our own folders take `bundleDependencies` out of its `package.json`, and replace a package of the registry, or do without it.

- `<location>: the registry ...`: the entry does not state what the registry states for this package. Let npm write it again: delete the entry first, because npm keeps most wrong entries. When a `package.json` of our own asks for an address, a repository, an archive or a tag, state a version of the registry there.
- `<folder>: the package.json states ...` or `<location>: npm states ...`: the lockfile is older than that `package.json`, or a field of the entry is wrong. Let npm write the lockfile again. When the line stays, delete the field that it names, and run the command again.
- `<location>: the lockfile has ..., and npm installs ...`: the lockfile does not fit what the packages ask for. Let npm write it again. When the line ends with `because of "<source>" from <place>` and stays, repair the source in that place.
- `npm installs without "<source>" from <place>`: npm could not get a peer dependency and keeps the package that stands in its place. Ask for versions that fit together.
- `"<source>" from <place>: another computer can read it in another way`: write a version, a range, a tag, `npm:<name>@<range>` or `file:<path from the package.json>`, without a backslash and not from the root or the home folder.
- `"<source>" from the field overrides: npm can link another folder`: take the folder out of `overrides`, and name it as a dependency in the `package.json` that needs it.

An entry of a package of the registry is never edited by hand, and none is deleted to make the check green: `npm install` would install the package all the same, and `npm ci` would refuse.

## A known vulnerability

The check is red when the severity is high, critical or unknown. The report lists the others too.

1. Read the advisory that the report links. The repair comes first, also when our code does not reach the vulnerable part.
2. For `bun.lock`: run `bun audit fix --dry-run`, then `bun audit fix`. When that leaves it, raise the dependency that brings the package in.
3. For a lockfile of npm: follow the line `repair:` of the report, in the folder of the lockfile.
   - `npm audit fix --package-lock-only`: run it with `--ignore-scripts`. Only the lockfile changes.
   - `install <name> <version>`: raise this dependency in the `package.json`, and let npm write the lockfile again. Compare the version with the installed one first: npm also proposes an older major version, and that is no repair.
   - `none is known to npm`: raise the package that has the advisory with `overrides` in that `package.json`. `overrides` does not reach a package that is bundled into another one.
4. Review the change of the lockfile, and run the check again.
5. When no version repairs it, replace the package that brings it in, or do without it.

The repair goes into the pull request in which the finding shows. A finding of the daily run on the default branch gets a pull request of its own.

## Exceptions

When nothing helps, for a vulnerability or for a lockfile that stays `NOT CHECKED`, report to the owner what was found, what was tried and why it failed. Only the owner allows an exception, and until then the check stays red.

An exception is one advisory identifier in `audit.exceptions.advisories` of `.github/scripts/config.json` and its row in `docs/security/audit-exceptions.md`. A test compares the two. Only `bun.lock` can have exceptions.

When the report says `The exception <identifier> is not needed any more`, remove it from both places. This line does not make the check red.
