# When GitHub Actions cannot start

Keep the PR open. Record the run URL, head SHA and the message from GitHub Actions.
Check the workflow event, draft state and runner availability. If GitHub reports a
billing or account restriction, record the blocker for the repository owner.

Use local commands only for necessary, focused diagnosis. A local result cannot
authorize a merge. Once the blocker is resolved, verify that GitHub Actions
completed the required checks for the current PR head before proceeding.
