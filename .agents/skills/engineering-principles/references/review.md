# Reviewing a change against the principles

The reviewer checks a change against the principles and returns a verdict.
In Review Desk the reviewer repairs its own findings: every one, at the root
cause, committed and pushed to the branch of the pull request, a repair of code
with a test that fails without it. No separate repair run is started. This is
the named exception of Review Desk from `proof-gives-authority-not-role`. A
probe the review needs, such as temporary logging or a negative control, runs
in a scratch copy or is removed afterwards, and is never committed.

1. **Read what the change must do:** the issue or plan it implements, the
   whole diff, the functions and tests it touches, and the evidence offered
   for it.
2. **Pick the principles it touches:** go through the index in
   [../SKILL.md](../SKILL.md) and open the reference of each principle the
   change could violate.
3. **Check each one:** compare the change with the principle's "Violated
   when" items. Verify the claims that matter yourself instead of trusting
   the description: read the code, or run a probe. Where the delivery
   procedure reserves heavy commands such as tests and builds for the
   coordinator, name the command and read its output instead of starting
   it.
4. **Report each finding:** the principle's id, the item violated, the file
   and line, and the evidence (command output or the code itself). A real
   defect that no principle names is reported too.
5. **Repair and give the verdict:** repair each finding, run the tests of the
   part the repair touches, and read the CI results of the repaired head when
   there are any. The verdict is passed, or changes requested with what could
   not be repaired. Name the exact version the verdict holds for (the commit),
   because it holds for that version only. When only the base branch is merged
   into it afterwards, the merge rules of the repository say whether the verdict
   stays valid.

This review is part of the independent review that a change needs before it
is merged. It does not replace the rest of that review, and it does not
authorize a merge by itself.
