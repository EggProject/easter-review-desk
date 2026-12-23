---
name: pull-requests
description: "Rules for branches, commits, pushes, pull requests, merges and tags in a GitHub repository. Use before creating a branch or continuing work on one, committing, pushing, opening a pull request or marking it ready, merging one, cleaning up a merged branch or worktree, or creating, moving or deleting a tag."
---

# Pull requests

## Mikor használd

- Branchet hozol létre, vagy egy meglévő munkabranchen folytatod a munkát.
- Commitolsz, pusholsz, pull requestet nyitsz, vagy készre jelölsz.
- Pull requestet mergelsz, megmerge-elt branchet vagy worktree-t takarítasz.
- Taget hozol létre, mozgatsz vagy törölsz.

## Eljárás

### The base branch

`<base>` in this skill is the base branch of the work. Never assume that it is called `main`.

- For a pull request that exists, it is that pull request's base, which GitHub gives: `gh pr view <n> --json baseRefName --jq .baseRefName`.
- For work that has no pull request yet (new work, or an existing work branch), it is the starting branch that the task's brief or issue names. When neither names one, it is the repository's default branch, which GitHub gives: `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`.

### The conflict check

```mermaid
flowchart TD
    A{"Does the branch have a pull request?"} -->|yes| B["gh pr view --json mergeable"]
    A -->|no| C["git fetch origin, then git merge-tree --write-tree origin/base HEAD"]
    B -->|UNKNOWN| B
    B -->|MERGEABLE| K(["keep the branch as it is"])
    B -->|CONFLICTING| M["merge origin/base, resolve, push for GitHub Actions"]
    C -->|"exit 0"| K
    C -->|"exit 1"| M
```

A work branch takes the base branch again only when it conflicts with it. A branch without a conflict is continued, pushed and merged as it is, even when the base branch has moved since.

- For a pull request that exists, GitHub decides: `gh pr view <n> --json mergeable --jq .mergeable` reads `MERGEABLE` (no conflict) or `CONFLICTING`. `UNKNOWN` means GitHub is still calculating it: ask again until it reads one of the other two.
- For a branch with no pull request yet, Git decides: after `git fetch origin`, `git merge-tree --write-tree origin/<base> HEAD` exits 0 when the merge is clean and 1 on a conflict.

On a conflict, merge `origin/<base>` into the branch, resolve the conflict, follow “Checks before a push” and push for GitHub Actions verification.

### Start from the current base branch

- **Work only from the base branch, freshly fetched from GitHub, and update the local base branch first.** That way nothing starts from an old state; no cached or offline fallback stands in for the fetch. Every step is required.
  1. Before new work or branch creation, run `git fetch origin` against the repository on GitHub and require exit code 0.
  2. Fast-forward the local base branch checkout to the freshly fetched `origin/<base>`: `git pull --ff-only origin <base>`, or, while on the base branch, a successful `git fetch origin` followed by `git merge --ff-only origin/<base>`.
  3. Verify that the local base branch equals the freshly fetched `origin/<base>`, and create the work branch from that commit. An existing work branch takes the freshly fetched base branch before implementation continues only when it conflicts with it ("The conflict check").
  4. Preserve uncommitted work: use a separate checkout of the base branch when needed; never stash, reset or discard it. A dirty or divergent base branch that cannot be updated is a blocker, not permission to start from an older commit.
  5. When the fetch fails, diagnose the actual error, retry the connection and, when available, check through the authenticated GitHub CLI; one failed attempt does not establish that GitHub is unavailable. A failed fetch gives no permission to proceed from the local base branch, a cached remote-tracking ref, or a local clone of an older checkout.
  6. If a fresh copy of the base branch still cannot be fetched, stop before branch creation or implementation and report the exact failed command, its error and the unresolved blocker. Do not substitute a cached commit, do not continue offline quietly, and do not claim that the remote or the local base branch is up to date without successful checks.
  7. Before pushing or opening a pull request, fetch again, update the local base branch, and merge `origin/<base>` into the branch only when the branch conflicts with it ("The conflict check").

### Branches and pull requests

- **Every change goes through a branch and a pull request**; nothing is committed to the base branch directly. A unit that changes a script in the workspace's own repository, with its tests, goes through a draft pull request there, as in a project repository, and through CI there once that repository has one.
- **A change to the rules of a project repository reaches its default branch at once and waits for nothing.** The rules are its agent instruction files and its `.agents/`, and the change is a rule, a command, a process step or a fact about a tool or API the repository is built on. It goes in a pull request of its own, typed `docs`, opened and marked ready at once and merged as soon as the checks below allow, never left on a branch beside other work. It waits for no other pull request and no plan step. Every session and every harness reads these files from the default branch, so a rule left on a branch is a rule nobody follows (the owner's decision: a rule change goes back to the default branch immediately and does not wait). Text that describes code a branch adds or changes, such as the layout entry of a new file or a new CI job's description, goes with that code in its pull request, because the rules on the default branch describe the code on the default branch.
- Open a draft with `gh pr create --draft`. GitHub Actions starts no runner for drafts. Mark it ready with `gh pr ready <n>` to verify its current head. Each subsequent push to the ready PR triggers a new run. Check all 31 names required by `main`, even for documentation. These include `plan`, `gates`, `CI complete`, `verify (1)` through `verify (12)` and `browser (1)` through `browser (16)`. A job-level `if` must skip unassigned numbers before a runner starts. Both `CI complete` and `merge-pr.ts` must match every numbered job to the affected plan, requiring `success` for selected jobs and `skipped` for all others.

### Commit and pull request text

- Write the commit message following the template in the workspace's `.agents/templates/git/commit.md`.
- Write the pull request's title and body following the template in the workspace's `.agents/templates/git/pr.md`.

### Checks before a push

- GitHub Actions runs CI. Limit local work to strictly necessary, focused diagnostics, such as using [actionlint](https://github.com/rhysd/actionlint) to investigate a workflow error. Record the command and findings. Only the hosted result counts for merge.
- Keep skip markers and skip-checks trailers off the final commit. Fix failures at their cause and verify the corrected head in GitHub Actions. If a hosted run cannot start, follow [the recovery procedure](references/no-actions-minutes.md).

### Merge

```mermaid
flowchart TD
    Ready{"Authorized, reviewed, mergeable and verified on GitHub Actions?"} -->|yes| Merge["Use the repository merge procedure"]
    Ready -->|no| Stop["Resolve the blocker"]
    Merge --> Verify["Identify every landed commit, including release commits"]
    Verify --> Update{"Local base current and all commits present?"}
    Update -->|no| Stop
    Update -->|yes| Release{"Another authorized release pull request?"}
    Release -->|yes| Ready
    Release -->|no| Cleanup["Clean up and report"]
```

1. Confirm merge permission, including permission already granted for the session. Require independent review or the prescribed inspection for generated releases. Check that the exact reviewed head is mergeable ("The conflict check").
2. Follow [the merge procedure](../../../.github/merge.md) from clean trusted `main`. Use `merge-pr.ts` for every squash. It verifies the existing successful GitHub Actions run for the exact ordinary PR head. Missing, skipped, failed or mismatched runs block the merge. Retain the run URL, tested revisions and squash SHA. Never push directly to the base branch.
3. **Immediately after every merge, update the user's local base checkout.** Do this before cleanup, reporting completion or starting other work. Include release pull requests. If a later release step fails, still verify every merge that already landed.
   - Read `gh pr view <number> --json state,baseRefName,headRefName,headRefOid,mergeCommit` for each pull request. Require `MERGED` and match `mergeCommit.oid` against the merge result. For a squash, use the full identifier of the squash commit. The original work branch head can have different ancestry.
   - Locate the user's checkout of the actual base branch with `git worktree list --porcelain` and confirm its `origin` points to the merged repository. From this skill's directory run [update-local-base.sh](scripts/update-local-base.sh) with that checkout, the base branch and every landed commit on that branch.

     ```sh
     sh scripts/update-local-base.sh "$base_checkout" "$base_branch" "$landed_commit"
     ```

     Pass the version squash as the landed commit after a release merge. Require exit status zero. The script verifies ancestry, fast-forwards the checked-out branch and compares its tip with the live remote. Preserve all local edits. If blocked, report the failed step, resolve the cause and repeat verification. Never substitute a different checkout, stash, reset or force an update.
4. Check for an outstanding release pull request. Check the release App and machine inspection, then use the same merge procedure from updated main for an eligible version PR.
5. Follow the [clean skill](../clean/SKILL.md) after success, failure and interruption. Verify the [automatic cleanup](../../../.github/merge.md#cleanup-and-recovery) of each build cache, Docker resource and disposable checkout. Retain the required evidence. Clean up only the merged work branch and its worktrees. Verify that neither the local nor remote branch has advanced beyond `headRefOid` before deleting either. Preserve worktrees with local changes. Use `git push origin --delete <work-branch>` for an existing remote work branch, `git worktree remove <path>` for each clean worktree, then `git branch -d <work-branch>` and `git fetch --prune origin`. If Git refuses safe deletion, report what remains. Never force cleanup or delete tags.

### Tags

- **A pushed tag is never moved or deleted**: a version has to name the same files wherever it was installed.

## Buktatók

- **A `main` nevű alapbranch feltételezése:** az alapbranch a pull request vagy a feladat megnevezte branch, ennek híján a repository alapértelmezett branche; a nevét nem találod ki ("The base branch").
- **Egyetlen elbukott `git fetch`:** nem bizonyítja, hogy a GitHub nem érhető el, és nem ad engedélyt arra, hogy a helyi vagy gyorsítótárazott alapbranchről indulj; a hibát diagnosztizálod, és újrapróbálod ("Start from the current base branch").
- **Skip-jelölő a végső fejen:** az utolsó commit, amelyet egy nyitott pull requestre küldesz, nem hordoz GitHub Actions skip-jelölőt, mert a köztes munkára kért kihagyás nem terjed ki a végső ellenőrzésre ("Checks before a push").
- **Ütközés nélküli alapbranch-frissítés:** ha egy ütközésmentes, zöld CI-jű branchbe az elmozdult alapbranchet is bemergeled, új fej, új CI-futás és új review jön, és a merge órákat késik. Ezért az alapbranchet csak ütközésnél húzod be ("The conflict check").
- **Takarítás erőltetve:** a `git branch -D` és a `git worktree remove --force` nem használható, mert elvinné a base-en kívüli commitokat vagy a nem commitolt fájlokat; az ilyen branch vagy worktree marad, és blokkolóként jelented ("Merge").
- **Pull request link egy másnak szóló üzenetben:** ha egy üzenet (chat, issue-komment) arra mutat, amit egy pull request hoz létre (skill, dokumentum, szkript), az olvasónak a merge utáni, tartós helye kell: a fájl linkje a base branchen (`https://github.com/<owner>/<repo>/blob/<base>/<path>`). A pull request egyszeri változás, amely a merge után lezárul. Ha még nincs mergelve, előbb merge (engedéllyel), vagy az üzenet megmondja, hogy a merge után hol lesz.

## Ellenőrzés

- A helyi alapbranch egyezik a frissen fetch-elt `origin/<base>`-zel, mielőtt a munkabranchet létrehozod.
- Merge előtt a `gh pr view <n> --json mergeable --jq .mergeable` értéke `MERGEABLE`, és a kész PR pontos fején sikeres a GitHub Actions ellenőrzése.
- Minden beolvasztás után a felhasználó helyi alapága egyezik a távoli ággal, és tartalmazza a beolvasztott commitokat a kiadási változtatásokkal együtt. Az ellenőrzés eredményét a „Merge” szakasz szerinti szkript adja.
- Takarítás után a `git branch -a` és a `git worktree list` nem nevezi meg a merge-elt branchet és a worktree-jét.
