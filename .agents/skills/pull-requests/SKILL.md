---
name: pull-requests
description: "Rules for branches, commits, pushes, pull requests, merges and tags in a GitHub repository. Loaded before a branch is created or work on one continues, before a commit, a push, opening a pull request or marking it ready, merging one, cleaning up a merged branch or worktree, or creating, moving or deleting a tag, or when the package check bun-audit is red."
---

# Pull requests

## Mikor használd

- Branchet hozol létre, vagy egy meglévő munkabranchen folytatod a munkát.
- Commitolsz, pusholsz, pull requestet nyitsz, vagy készre jelölsz.
- Pull requestet mergelsz, megmerge-elt branchet vagy worktree-t takarítasz.
- Taget hozol létre, mozgatsz vagy törölsz.
- The package check `bun-audit` is red.

## Eljárás

### The base branch

`<base>` in this skill is the base branch of the work. Never assume that it is called `main`.

- For a pull request that exists, it is that pull request's base, which GitHub gives: `gh pr view <n> --json baseRefName --jq .baseRefName`.
- For work that has no pull request yet (new work, or an existing work branch), it is the starting branch that the task's brief or issue names. When neither names one, it is the repository's default branch, which GitHub gives: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`.

### The base branch check

```mermaid
flowchart TD
    A{"Is a review, gh pr ready or the merge next?"} -->|no| L["keep working"]
    A -->|yes| F["git fetch origin"]
    F --> B{"git merge-base --is-ancestor: is origin/base in the branch?"}
    B -->|"exit 0"| K(["go on with that step"])
    B -->|"exit 1"| M["merge origin/base into the branch"]
    M --> C{"Conflict?"}
    C -->|yes| R["resolve it: after an accepted review this needs a new review"]
    C -->|no| P["push"]
    R --> P
    P --> T["run the tests of the part the work touches"]
    T --> E{"Do they pass?"}
    E -->|yes| K
    E -->|no| G["repair the break, and have the repair reviewed"]
    G --> T
```

The base branch goes into the work branch, also without a conflict, on three occasions:

1. right before a review starts, so that the review reads the state that is going to be merged;
2. right before `gh pr ready`;
3. right before the merge, when the base branch has moved again.

A branch that lacks the newest commit of the base branch is not merged. Where the ruleset of the base branch demands it, GitHub refuses such a merge also without a conflict; this command then prints `true`: `gh api repos/<owner>/<repo>/rules/branches/<base> --jq '.[] | select(.type == "required_status_checks") | .parameters.strict_required_status_checks_policy'`.

- After `git fetch origin`, `git merge-base --is-ancestor refs/remotes/origin/<base> <head>` exits 0 when the branch contains the newest base branch, and 1 when it does not. `<head>` is `HEAD` in the checkout of the branch, or `refs/remotes/origin/<branch>`. `gh pr view <n> --json mergeable` does not answer this: it reads `MERGEABLE` also for a branch that lacks the newest commit of the base branch.
- On 1, merge `refs/remotes/origin/<base>` into the branch, resolve a conflict when there is one, and push. `gh pr update-branch <n>` does the same on GitHub for a pull request without a conflict whose branch is not checked out.
- Commit what is not committed yet before that merge, because Git refuses a merge that would overwrite uncommitted changes.

### Start from the current base branch

- **Work only from the base branch, freshly fetched from GitHub, and update the local base branch first.** That way nothing starts from an old state; no cached or offline fallback stands in for the fetch. Every step is required.
  1. Before new work or branch creation, run `git fetch origin` against the repository on GitHub and require exit code 0.
  2. Fast-forward the local base branch checkout to the freshly fetched `origin/<base>`: `git pull --ff-only origin <base>`, or, while on the base branch, a successful `git fetch origin` followed by `git merge --ff-only origin/<base>`.
  3. Verify that the local base branch equals the freshly fetched `origin/<base>`, and create the work branch from that commit. An existing work branch takes the freshly fetched base branch on the occasions that "The base branch check" names.
  4. Preserve uncommitted work: use a separate checkout of the base branch when needed; never stash, reset or discard it. A dirty or divergent base branch that cannot be updated is a blocker, not permission to start from an older commit.
  5. When the fetch fails, diagnose the actual error, retry the connection and, when available, check through the authenticated GitHub CLI; one failed attempt does not establish that GitHub is unavailable. A failed fetch gives no permission to proceed from the local base branch, a cached remote-tracking ref, or a local clone of an older checkout.
  6. If a fresh copy of the base branch still cannot be fetched, stop before branch creation or implementation and report the exact failed command, its error and the unresolved blocker. Do not substitute a cached commit, do not continue offline quietly, and do not claim that the remote or the local base branch is up to date without successful checks.
  7. Before pushing or opening a pull request, fetch again and update the local base branch; the work branch takes it as "The base branch check" says.

### Branches and pull requests

- **Every change goes through a branch and a pull request**; nothing is committed to the base branch directly. A unit that changes a script in the workspace's own repository, with its tests, goes through a draft pull request there, as in a project repository, and through CI there once that repository has one.
- **A change to the rules of a project repository reaches its default branch at once and waits for nothing.** The rules are its agent instruction files and its `.agents/`, and the change is a rule, a command, a process step or a fact about a tool or API the repository is built on. It goes in a pull request of its own, typed `docs`, opened and reviewed at once and merged as soon as the checks below allow, never left on a branch beside other work. It waits for no other pull request and no plan step. Every session and every harness reads these files from the default branch, so a rule left on a branch is a rule nobody follows (the owner's decision: a rule change goes back to the default branch immediately and does not wait). Text that describes code a branch adds or changes, such as the layout entry of a new file or a new CI job's description, goes with that code in its pull request, because the rules on the default branch describe the code on the default branch.
- **A pull request stays a draft until the review has accepted it.** `gh pr create --draft` opens it, and GitHub Actions starts no runner for a draft. During the work, the review and the repairs only the tests of the part the change touches run, on the author's machine. After the accepted review, bring in the base branch ("The base branch check"). When that brought a conflict, the resolved conflict needs a new review first. Then `gh pr ready <n>` (or "Ready for review") starts the full CI on the current head; sometimes that run does not come, and step 2 of "Merge" says what to do then. When the CI is red, or a defect is found later, take the pull request back with `gh pr ready <n> --undo`, repair it, have the new head reviewed, and mark it ready again. Merge only a ready pull request whose head has green CI; GitHub refuses to merge a draft.
- Check all 36 names required by `main`, even for documentation. These include `pull request title`, `plan`, `gates`, `CI complete`, `verify (1)` through `verify (12)`, `browser (1)` through `browser (16)`, `codeql-actions`, `codeql-javascript-typescript`, `codeql-python` and `bun-audit`. A job-level `if` must skip unassigned numbers before a runner starts. Both `CI complete` and `merge-pr.ts` must match every numbered job to the affected plan, requiring `success` for selected jobs and `skipped` for all others.

### Commit and pull request text

- Write the commit message following the template in the workspace's `.agents/templates/git/commit.md`.
- Write the pull request's title and body following the template in the workspace's `.agents/templates/git/pr.md`.

### Checks before a push

- GitHub Actions runs CI, and only the hosted result counts for merge. While a pull request is a draft, run the tests of the part the change touches, with the project's own test commands, and [actionlint](https://github.com/rhysd/actionlint) for a changed workflow file. No full local run of the tests, the build or the lint comes before a push or before `gh pr ready`. Record the command and findings.
- Keep skip markers and skip-checks trailers off the final commit. Fix failures at their cause and verify the corrected head in GitHub Actions. If a hosted run cannot start, follow [the recovery procedure](references/no-actions-minutes.md).
- **A red check `bun-audit` is repaired, never switched off,** in a repository that has `.github/scripts/audit/run.mts`. `mise exec -- node .github/scripts/audit/run.mts` gives the same report on the computer and installs nothing; behind a proxy, set `NODE_USE_ENV_PROXY=1`. The exit code, every reason for a lockfile that was not checked, the repair of a vulnerability and the rule for an exception are in [references/package-check.md](references/package-check.md).

### The author's own review

```mermaid
flowchart TD
    A["The own tests pass"] --> B{"How many lines of code changed?"}
    B -->|"0"| S
    B -->|"1 to 100"| L["/code-review low"]
    B -->|"more than 100"| M["/code-review medium"]
    L --> S{"Does the change, without its documents and tests, touch a part from the list of the security review?"}
    M --> S
    S -->|yes| T["/security-review, once"]
    S -->|no| F
    T --> F["Verify each finding, repair the true ones with a failing test"]
    F --> G{"Has /code-review run exactly once, and did a repair change code since?"}
    G -->|yes| R["/code-review once more, at the same level"]
    R --> F
    G -->|no| Z(["Independent review"])
```

- **The author of a change of code runs the skill `code-review` of Claude Code before the independent review.** It takes no review away. The number of changed lines decides the level, and nothing else does: more than 100 is `medium`, 1 to 100 is `low`, and with 0 it does not run. This command, run in the root of the repository, counts the added and the deleted lines without documents, tests, fixtures and lock files:

  ```bash
  git diff --numstat refs/remotes/origin/<base>...HEAD -- . ':(exclude)*.md' ':(exclude)*package-lock.json' ':(exclude)*bun.lock' ':(exclude,glob)**/test/**' ':(exclude,glob)**/tests/**' ':(exclude,glob)**/fixtures/**' ':(exclude)*.test.*' ':(exclude)*.spec.*' | awk '{ lines += $1 + $2 } END { print lines + 0 }'
  ```

  The call names the level and the target: `/code-review medium refs/remotes/origin/<base>...HEAD`. When the repair of a finding, of this skill or of `security-review`, changed code after its first run, it runs once more at the same level, and never a third time.
- **The author repairs these findings without the option `--fix`,** because a repair by `--fix` can open a new hole while every test stays green. The author verifies each finding, writes a test that fails, and then repairs it. A finding that is not true changes nothing; write down why.
- **The skill `security-review` runs once, in the same place, when the change touches one of these parts, and otherwise not at all:** a workflow, a permission or a secret; the reading of text from outside (an issue, a comment, an event, a package); the start of an external program or a shell; a download, a new dependency or an install script; a script that deletes, pushes or publishes. The number of lines does not matter here, because a new dependency can change nothing but a lock file. When only documents or tests changed, it does not run.

### Review rounds

```mermaid
flowchart TD
    P["The pull request is a draft: bring in the base branch"] --> A["Independent review"]
    A --> B{"Findings?"}
    B -->|no| Y(["Accepted: bring in the base branch, then gh pr ready"])
    B -->|yes| C{"Third round or later, with the same class of defect again?"}
    C -->|no| R["The reviewer repairs each finding at its root cause and pushes"]
    C -->|yes| E["The single repairs stop: the reviewer solves the common cause in every place that has it"]
    R --> T["Run the affected tests"]
    E --> T
    T --> A
```

- **The reviewer repairs every finding itself, at the root cause,** in the same run, and commits and pushes the repair to the branch of the pull request. A repair of code comes with a test that fails without it. The same reviewer then looks at the repaired head, which is the next round, and its verdict names that commit. No separate repair run is started, no second reviewer is asked for, and a defect found during the work gets no issue of its own: it is repaired in the same pull request. This is the named exception of Review Desk from the principle `proof-gives-authority-not-role` of the skill `engineering-principles`.
- **The same class of defect in a third round of review stops the repairs.** Findings are of one class when they come from the same cause, also in another file or sentence. The next step is then no further repair of the single finding: read the findings of all rounds together, name the cause they share, and remove it at once in every place that has it. Then the next round starts.

### Merge

```mermaid
flowchart TD
    Ready{"Authorized, and accepted by the review?"} -->|no| Stop["Resolve the blocker"]
    Ready -->|yes| Base{"Does the head contain origin/base?"}
    Base -->|no| Bring["Bring it in, and wait for the CI"]
    Bring --> Base
    Base -->|yes| Clear{"Green CI in all three lists, and no path-leak label?"}
    Clear -->|no| Stop
    Clear -->|yes| Merge["Use the repository merge procedure"]
    Stop --> Ready
    Merge --> Verify["Identify the landed commit"]
    Verify --> Update{"Local base current and the commit present?"}
    Update -->|no| Stop
    Update -->|yes| Release["Check the Release run"]
    Release --> Cleanup["Clean up and report"]
```

1. Confirm merge permission, including permission already granted for the session. Require independent review that accepted the change.
2. **Right before the merge, three conditions hold for the exact head.**
   1. The head contains the freshly fetched base branch ("The base branch check").
   2. Every check of every CI run that the files of the head start is green, not only the ones a ruleset names. `gh pr checks` does not show all of them, because GitHub evaluates for a pull request only [the checks of some events](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks). So list what is not green on the head, with its result, name and address. `<commit>` is the full hash that `gh pr view <n> --json headRefOid --jq .headRefOid` prints, never `HEAD`, which the API reads as the newest commit of the default branch:

      ```bash
      gh api --paginate "repos/<owner>/<repo>/commits/<commit>/check-runs?per_page=100" --jq '.check_runs[] | select(.app.slug != "github-actions") | select(.conclusion | IN("success", "neutral", "skipped") | not) | "\(.conclusion) \(.name) \(.html_url)"'
      gh api --paginate "repos/<owner>/<repo>/actions/runs?head_sha=<commit>&per_page=100" --jq '.workflow_runs | group_by([.workflow_id, .event])[] | map(select(.conclusion | IN("skipped", "cancelled") | not)) as $ran | .[] | . as $run | ({"skipped": 60, "cancelled": 0}[$run.conclusion // ""]) as $window | select($window == null or (any($ran[]; (.created_at | fromdate) + $window >= ($run.created_at | fromdate)) | not)) | select(.conclusion | IN("success", "neutral") | not) | "\(.conclusion) \(.name) \(.event) \(.html_url)"'
      gh api --paginate "repos/<owner>/<repo>/commits/<commit>/status?per_page=100" --jq '.statuses[] | select(.state != "success") | "\(.state) \(.context) \(.target_url)"'
      ```

      Every line of the three outputs counts, without an exception, and each output lists what the other two do not. The first lists the check runs of programs other than GitHub Actions. The second lists the workflow runs of GitHub Actions, each with the result of all its jobs, also a run that ended before it had a job (`startup_failure`, `action_required`). The third lists the [commit statuses](https://docs.github.com/en/rest/commits/statuses), which some programs write in place of a check run.

      The second command leaves out a `cancelled` or `skipped` run that another run of the same workflow for the same event replaced. That other run is neither cancelled nor skipped, and it was created at the same time or later; for a `skipped` run, also at most 60 seconds earlier. GitHub creates the runs of one moment in any order, and a run from long before a draft was edited has not checked the edited title.

      A `skipped` line means that the workflow has checked nothing on this head, although GitHub counts [a skipped job as successful](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-jobs-with-conditions), also for a required check. The real run comes some seconds after `gh pr ready <n>`, and sometimes it does not come.

      Empty output also comes from a head on which nothing has started yet: `gh api --paginate "repos/<owner>/<repo>/actions/runs?head_sha=<commit>&per_page=100" --jq '.workflow_runs[] | "\(.conclusion) \(.name)"'` lists every workflow run of the head, with `null` for a run that has not ended.

      ```mermaid
      flowchart TD
          A["Run the three commands for the head"] --> B{"What do the lines say?"}
          B -->|"nothing, and every check that the workflow files start on this head has ended"| Z(["The CI is green"])
          B -->|"null, pending, or nothing while such a check has not started or not ended"| C["Wait until the runs have ended"]
          C --> A
          B -->|"action_required"| P["Ask the user: a person has to approve the run"]
          P -->|"approved"| C
          B -->|"skipped"| S{"Has a minute passed since the last gh pr ready?"}
          S -->|no| W["Wait until that minute has passed"]
          W --> A
          S -->|yes| T{"Was gh pr ready already repeated for this head?"}
          T -->|no| R["gh pr ready --undo, then gh pr ready"]
          R --> W
          T -->|yes| U["Report it to the user as a blocker"]
          B -->|"another result"| F["Open the address and find the cause"]
          F --> G{"What does the repair change?"}
          G -->|"a file"| H["gh pr ready --undo, repair, review and gh pr ready: the new head has its own lists"]
          G -->|"a text that came with the event of the run, such as a review or a comment"| E["Repair the text, then push an empty commit: git commit --allow-empty"]
          G -->|"neither"| I["Remove the cause, then start the run again"]
          H --> A
          E --> A
          I -->|"started"| C
          I -->|"GitHub refuses, or the line is a commit status, which has no run"| E
      ```

      `gh run rerun <run id>` starts a run again; the run id stands in the address after `/actions/runs/`. The new result replaces the old one in the lists. For a repaired review or comment this does not help, because the run reads the old text again.
   3. The pull request does not have the label `path-leak`, which says that a text of the pull request contains the path of a home folder. This command must not print it:

      ```bash
      gh pr view <n> --json labels --jq '.labels[].name'
      ```

      `merge-pr.ts` refuses such a pull request too, and a merge on the GitHub page asks for the same look. The label is needed beside the three lists, because these show only the runs of this head: a run for a comment in the conversation stands on the default branch, and a run for an earlier review can stand on an earlier head. When the command prints the label, first follow the section "A path that was sent" in `references/rules.md` of the skill `github-issue-flow`, then begin again with 2.1.

   When the base branch has moved since, also without a conflict, bring it in as "The base branch check" says, and wait for green CI on the new head. When it brings a conflict, run `gh pr ready <n> --undo` first, because the resolved conflict needs a new review.

   **An accepted review stays valid when only the base branch came into the branch after it, without a conflict.** Green CI on the new head is enough then, because it runs on both changes together. This is a deliberate exception from the principle `evidence-bound-to-the-exact-version` of the skill `engineering-principles`, and it covers only the review: the CI has to be green on exactly the head that is merged. After a resolved conflict, or any other change, the new head needs a new review.
3. Follow [the merge procedure](../../../.github/merge.md) from clean trusted `main`. Use `merge-pr.ts` for every squash. It verifies the existing successful GitHub Actions run for the exact PR head. Missing, skipped, failed or mismatched runs block the merge. Retain the run URL, tested revisions and squash SHA. Never push directly to the base branch.
4. **Immediately after every merge, update the user's local base checkout.** Do this before cleanup, reporting completion or starting other work. If the Release run fails, still verify the merge that already landed.
   - Read `gh pr view <number> --json state,baseRefName,headRefName,headRefOid,mergeCommit` for each pull request. Require `MERGED` and match `mergeCommit.oid` against the merge result. For a squash, use the full identifier of the squash commit. The original work branch head can have different ancestry.
   - Locate the user's checkout of the actual base branch with `git worktree list --porcelain` and confirm its `origin` points to the merged repository. From this skill's directory run [update-local-base.sh](scripts/update-local-base.sh) with that checkout, the base branch and every landed commit on that branch.

     ```sh
     sh scripts/update-local-base.sh "$base_checkout" "$base_branch" "$landed_commit"
     ```

     Require exit status zero. The script verifies ancestry, fast-forwards the checked-out branch and compares its tip with the live remote. Preserve all local edits. If blocked, report the failed step, resolve the cause and repeat verification. Never substitute a different checkout, stash, reset or force an update.
5. Check the [Release run](../../../.github/merge.md#releases) of the landed commit. It tags and publishes the version without a pull request.
6. Follow the [clean skill](../clean/SKILL.md) after success, failure and interruption. Verify the [automatic cleanup](../../../.github/merge.md#cleanup-and-recovery) of each build cache, Docker resource and disposable checkout. Retain the required evidence. Clean up only the merged work branch and its worktrees, with [clean-merged.mjs](scripts/clean-merged.mjs). Run it in a checkout of the repository, outside of the worktree that goes, with the script's path in this skill's folder:

   ```bash
   mise exec -- node <this skill's folder>/scripts/clean-merged.mjs --repo <owner>/<repository> <n>
   ```

   ```mermaid
   flowchart TD
       A{"MERGED, and not from a fork?"} -->|no| X(["Exit code 1: nothing was removed"])
       A -->|yes| C{"Is there a local branch?"}
       C -->|no| R
       C -->|yes| D{"Is it the merged commit, if needed after a fast-forward?"}
       D -->|no| X
       D -->|yes| W{"Does Git remove every worktree of the branch?"}
       W -->|no| K(["Exit code 1: the branch stays here, nothing is deleted on GitHub"])
       W -->|yes| L["Delete the local branch"]
       L --> R{"Does the branch on GitHub still stand at the merged commit?"}
       R -->|"yes, or it is already gone"| P["Delete it and its remote-tracking ref"]
       P --> Z(["Exit code 0"])
       R -->|no| Y(["Exit code 1: it stays on GitHub, the rest is removed"])
   ```

   On exit code 1 something stayed in place, and the output says what and why: commits outside of the merged pull request, an uncommitted or untracked file, a locked worktree, a worktree or another repository inside the worktree, a file whose changes Git is set to ignore, a branch that the main worktree has checked out, or work that somebody pushed after the merge. Report it as a blocker with that output, and never remove it by force: `git branch -D` and `git worktree remove --force` are not used. After the cause is gone, run the script again; what is already removed does not disturb it. A file that `.gitignore` names goes with the worktree, so first move out of it what has to stay. It touches only the branch and the worktrees of that pull request, never a tag ("Tags").

### Tags

- **A pushed tag is never moved or deleted**: a version has to name the same files wherever it was installed.

## Buktatók

- **A `main` nevű alapbranch feltételezése:** az alapbranch a pull request vagy a feladat megnevezte branch, ennek híján a repository alapértelmezett branche; a nevét nem találod ki ("The base branch").
- **Egyetlen elbukott `git fetch`:** nem bizonyítja, hogy a GitHub nem érhető el, és nem ad engedélyt arra, hogy a helyi vagy gyorsítótárazott alapbranchről indulj; a hibát diagnosztizálod, és újrapróbálod ("Start from the current base branch").
- **Skip-jelölő a végső fejen:** az utolsó commit, amelyet egy nyitott pull requestre küldesz, nem hordoz GitHub Actions skip-jelölőt, mert a köztes munkára kért kihagyás nem terjed ki a végső ellenőrzésre ("Checks before a push").
- **A green summary of the checks:** `gh pr checks` and the field `statusCheckRollup` leave out the runs of some events altogether, and `gh pr checks` keeps [only the newest run](https://github.com/cli/cli/blob/402901daf95f1035868ff9b3ca73ed4e5a9c9e5c/pkg/cmd/pr/checks/aggregate.go) for each name, workflow and event. Nothing says that a red run is missing. A run that ended before it had a job stands only in the list of the workflow runs. So read all three lists: the check runs, the workflow runs and the commit statuses ("Merge").
- **A pull request that is ready, but whose CI skipped everything:** after `gh pr ready` sometimes no run comes that is not `skipped`, seen when a commit was pushed only seconds before. The head then has only the skipped checks of the draft. The GraphQL field `statusCheckRollup.state` reads `SUCCESS`, and of the three commands of "Merge" only the second one shows it, so its `skipped` lines are never passed over.
- **The title or the description edited right before the merge:** where a required check runs on the event `edited`, the edit starts that check again on the same head. Until it ends, the merge is blocked, although every check was green before. Edit first, then wait for the checks, then merge ("Merge").
- **The short name of a branch in a command that decides something:** Git takes a tag with the name `origin/main` before the remote-tracking branch, prints only a warning and exits with 0 ([gitrevisions](https://git-scm.com/docs/gitrevisions)). A command that compares a branch with its base branch names it in full, `refs/remotes/origin/<base>` ("The base branch check").
- **Cleaning up by hand:** a squash merge puts a new commit on the base branch, so neither `git branch --merged` nor `git branch -d` on a branch that follows the base branch recognizes merged work, and a local branch that only lacks the last commits looks like unmerged work. The script compares the commits with the merged pull request instead ("Merge").
- **`--force-with-lease` for a branch that is gone:** with the full name of the ref Git answers `stale info`, the same as for a branch that moved, so the answer does not tell the two apart. Ask first whether the branch exists (`git ls-remote`), and let the lease guard only the deletion.
- **A setting of Git that changes what a command removes or publishes:** with `status.showUntrackedFiles=no`, `git worktree remove` deletes untracked files; with `fetch.pruneTags`, or a refspec for tags in `remote.<name>.fetch`, `git fetch --prune` deletes tags that exist only here; with `push.followTags`, every `git push` publishes annotated tags too, `--delete` included. None of them ends with an error. A command that removes or pushes in a script therefore states the option itself, and a test runs it with each of these settings ("Merge").
- **Takarítás erőltetve:** a `git branch -D` és a `git worktree remove --force` nem használható, mert elvinné a base-en kívüli commitokat vagy a nem commitolt fájlokat; az ilyen branch vagy worktree marad, és blokkolóként jelented ("Merge").
- **Pull request link egy másnak szóló üzenetben:** ha egy üzenet (chat, issue-komment) arra mutat, amit egy pull request hoz létre (skill, dokumentum, szkript), az olvasónak a merge utáni, tartós helye kell: a fájl linkje a base branchen (`https://github.com/<owner>/<repo>/blob/<base>/<path>`). A pull request egyszeri változás, amely a merge után lezárul. Ha még nincs mergelve, előbb merge (engedéllyel), vagy az üzenet megmondja, hogy a merge után hol lesz.

## Ellenőrzés

- A helyi alapbranch egyezik a frissen fetch-elt `origin/<base>`-zel, mielőtt a munkabranchet létrehozod.
- Merge előtt a friss `git fetch origin` után a `git merge-base --is-ancestor refs/remotes/origin/<base> refs/remotes/origin/<branch>` 0-val lép ki, a kész PR pontos fején zöld a CI, és a review elfogadta a változást.
- Before a merge, `gh pr view <n> --json labels --jq '.labels[].name'` does not print `path-leak`.
- Minden beolvasztás után a felhasználó helyi alapága egyezik a távoli ággal, és tartalmazza a beolvasztott commitokat. Az ellenőrzés eredményét a „Merge” szakasz szerinti szkript adja.
- Takarítás után a `git branch -a` és a `git worktree list` nem nevezi meg a merge-elt branchet és a worktree-jét.
- The clean-up after a merge exits with 0, or its output stands in the report as a blocker.
- After a change of [clean-merged.mjs](scripts/clean-merged.mjs) its tests pass, from the folder of the skill: `node --test scripts/test/` ([scripts/test/clean-merged.test.mjs](scripts/test/clean-merged.test.mjs)).
