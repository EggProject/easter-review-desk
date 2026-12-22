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
    B -->|CONFLICTING| M["merge origin/base, resolve, run the checks, push"]
    C -->|"exit 0"| K
    C -->|"exit 1"| M
```

A work branch takes the base branch again only when it conflicts with it. A branch without a conflict is continued, pushed and merged as it is, even when the base branch has moved since (the owner, in English: "if CI shows no conflict and the merge is possible, the branch does not need to be updated").

- For a pull request that exists, GitHub decides: `gh pr view <n> --json mergeable --jq .mergeable` reads `MERGEABLE` (no conflict) or `CONFLICTING`. `UNKNOWN` means GitHub is still calculating it: ask again until it reads one of the other two.
- For a branch with no pull request yet, Git decides: after `git fetch origin`, `git merge-tree --write-tree origin/<base> HEAD` exits 0 when the merge is clean and 1 on a conflict.

On a conflict, merge `origin/<base>` into the branch, resolve the conflict, run the checks again ("Checks before a push"), and push.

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
- **Open a pull request as a draft, and mark it ready only for its final verification, where the CI skips drafts.** `gh pr create --draft` opens it. Where the CI runs on a draft too (its pull-request jobs carry no `if:` that skips a draft, as the `ci-workflows` skill sets up), a draft saves no CI time: open the pull request ready (`gh pr create` without `--draft`), and as a draft only while the work is not mergeable yet (the owner, in English: "where CI starts on a draft, do not make a draft unless it is needed"). `gh pr ready <n>` (or "Ready for review") starts the full run on the current head. How CI treats a draft, a later push, `workflow_dispatch` and the `paths-ignore` list is set in the `ci-workflows` skill ("CI setup"). A push to the base branch starts no CI run, so a pull request's run is the only one a change gets. Merge only a ready pull request whose head has green CI, except while the account has no Actions minutes ([references/no-actions-minutes.md](references/no-actions-minutes.md)); GitHub refuses to merge a draft. In a private repository on GitHub Free, branch protection, rulesets and required status checks are unavailable (the API answers 403, "Upgrade to GitHub Pro"): draft status is the only gate GitHub enforces, and a label or a job could block nothing. A pull request that changes only the files `paths-ignore` lists starts no CI run; that is not a skip marker, and its report says no run started. Every CI rule in this skill and in the `ci-workflows` skill is binding, and together they keep CI from running where it adds nothing (the owner, in English: "save CI time, so CI does not run on every push to an open pull request"; "it will help so that not so much CI runs"; "following them is mandatory").

### Commit and pull request text

- Write the commit message following the template in the workspace's `.agents/templates/git/commit.md`.
- Write the pull request's title and body following the template in the workspace's `.agents/templates/git/pr.md`.

### Checks before a push

- Run the checks that exercise the change before pushing. Validate changed workflows with [actionlint](https://github.com/rhysd/actionlint). Fix failures at their cause and repeat the affected checks. Where a trusted merge controller runs the complete verification after independent review, leave that single run to the controller. Otherwise run each affected job locally before the final verification. Record the commands and results.
- **CI runs on the final head of a pull request.** The last commit sent to an open pull request carries no GitHub Actions skip marker and no skip-checks trailer in its message. A skip explicitly requested for intermediate work does not extend to the final verification, and a restriction on local CLI or model execution is no permission to skip CI. Keep the repository's normal CI enabled on the final head and report its actual results for that commit; while the account has no Actions minutes, a runner's local run on that head is the gate instead ([references/no-actions-minutes.md](references/no-actions-minutes.md)).

### Merge

```mermaid
flowchart TD
    Ready{"Authorized, reviewed and mergeable?"} -->|yes| Merge["Use the repository merge procedure"]
    Ready -->|no| Stop["Resolve the blocker"]
    Merge --> Verify["Identify every landed commit, including release commits"]
    Verify --> Update{"Local base current and all commits present?"}
    Update -->|no| Stop
    Update -->|yes| Release{"Another authorized release pull request?"}
    Release -->|yes| Ready
    Release -->|no| Cleanup["Clean up and report"]
```

1. Confirm merge permission, including permission already granted for the session. Require independent review or the prescribed inspection for generated releases. Check that the exact reviewed head is mergeable ("The conflict check").
2. Use the repository's authorized merge procedure. Never push directly to the base branch. When a trusted controller performs the final checks and merge together, use that controller once and retain its results. For hosted checks, require success for every applicable run on the exact head, subject to [the documented runner fallback](references/no-actions-minutes.md). A workflow excluded by its path filters has no run to verify.
3. **Immediately after every merge, update the user's local base checkout.** Do this before cleanup, reporting completion or starting other work. Include release pull requests, even when one controller invocation lands both changes. If a later release step fails, still verify every merge that already landed.
   - Read `gh pr view <number> --json state,baseRefName,headRefName,headRefOid,mergeCommit` for each pull request. Require `MERGED` and match `mergeCommit.oid` against the merge result. For a squash, use the full identifier of the squash commit. The original work branch head can have different ancestry.
   - Locate the user's checkout of the actual base branch with `git worktree list --porcelain` and confirm its `origin` points to the merged repository. From this skill's directory run [update-local-base.sh](scripts/update-local-base.sh) with that checkout, the base branch and every landed commit on that branch.

     ```sh
     sh scripts/update-local-base.sh "$base_checkout" "$base_branch" "$landed_commit"
     ```

     Append `"$release_commit"` when the same operation merged a release too. Require exit status zero. The script verifies ancestry, fast-forwards the checked-out branch and compares its tip with the live remote. Preserve all local edits. If blocked, report the failed step, resolve the cause and repeat verification. Never substitute a different checkout, stash, reset or force an update.
4. Check for an outstanding release pull request. Follow the same procedure for any authorized release still due, respecting the controller's release limit.
5. Follow the [clean skill](../clean/SKILL.md) after success, failure and interruption. Verify the [automatic cleanup](../../../_github/merge.md#cleanup-and-recovery) of each build cache, Docker resource and disposable checkout. Retain the required evidence. Clean up only the merged work branch and its worktrees. Verify that neither the local nor remote branch has advanced beyond `headRefOid` before deleting either. Preserve worktrees with local changes. Use `git push origin --delete <work-branch>` for an existing remote work branch, `git worktree remove <path>` for each clean worktree, then `git branch -d <work-branch>` and `git fetch --prune origin`. If Git refuses safe deletion, report what remains. Never force cleanup or delete tags.

### Tags

- **A pushed tag is never moved or deleted**: a version has to name the same files wherever it was installed.

### No Actions minutes

When a CI run's jobs report "not started because recent account payments have failed or your spending limit needs to be increased", or the owner says the account has no Actions minutes, read [references/no-actions-minutes.md](references/no-actions-minutes.md) and follow it.

## Buktatók

- **A `main` nevű alapbranch feltételezése:** az alapbranch a pull request vagy a feladat megnevezte branch, ennek híján a repository alapértelmezett branche; a nevét nem találod ki ("The base branch").
- **Egyetlen elbukott `git fetch`:** nem bizonyítja, hogy a GitHub nem érhető el, és nem ad engedélyt arra, hogy a helyi vagy gyorsítótárazott alapbranchről indulj; a hibát diagnosztizálod, és újrapróbálod ("Start from the current base branch").
- **Draft ott, ahol a CI drafton is fut:** ha a CI a draftot nem hagyja ki, a draft CI-időt nem spórol, csak a merge-et tartja vissza, és egy ready előtt véget érő futás után a munka nem kerül be. Ezért ott a PR ready-ként nyílik, és draft csak addig, amíg a munka még nem mergelhető ("Branches and pull requests").
- **Skip-jelölő a végső fejen:** az utolsó commit, amelyet egy nyitott pull requestre küldesz, nem hordoz GitHub Actions skip-jelölőt, mert a köztes munkára kért kihagyás nem terjed ki a végső ellenőrzésre ("Checks before a push").
- **Ütközés nélküli alapbranch-frissítés:** ha egy ütközésmentes, zöld CI-jű branchbe az elmozdult alapbranchet is bemergeled, új fej, új CI-futás és új review jön, és a merge órákat késik. Ezért az alapbranchet csak ütközésnél húzod be ("The conflict check").
- **Takarítás erőltetve:** a `git branch -D` és a `git worktree remove --force` nem használható, mert elvinné a base-en kívüli commitokat vagy a nem commitolt fájlokat; az ilyen branch vagy worktree marad, és blokkolóként jelented ("Merge").
- **Pull request link egy másnak szóló üzenetben:** ha egy üzenet (chat, issue-komment) arra mutat, amit egy pull request hoz létre (skill, dokumentum, szkript), az olvasónak a merge utáni, tartós helye kell: a fájl linkje a base branchen (`https://github.com/<owner>/<repo>/blob/<base>/<path>`). A pull request egyszeri változás, amely a merge után lezárul. Ha még nincs mergelve, előbb merge (engedéllyel), vagy az üzenet megmondja, hogy a merge után hol lesz.

## Ellenőrzés

- A helyi alapbranch egyezik a frissen fetch-elt `origin/<base>`-zel, mielőtt a munkabranchet létrehozod.
- Merge előtt a `gh pr view <n> --json mergeable --jq .mergeable` értéke `MERGEABLE`, és a fejen zöld a CI (kivéve a csak `paths-ignore` fájlokat érintő PR-t, amely nem indít CI-t).
- Minden beolvasztás után a felhasználó helyi alapága egyezik a távoli ággal, és tartalmazza a beolvasztott commitokat a kiadási változtatásokkal együtt. Az ellenőrzés eredményét a „Merge” szakasz szerinti szkript adja.
- Takarítás után a `git branch -a` és a `git worktree list` nem nevezi meg a merge-elt branchet és a worktree-jét.
