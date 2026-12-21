#!/bin/sh
set -eu

stop_update() {
  printf '%s\n' "$1" >&2
  exit 1
}

[ "$#" -ge 3 ] || stop_update "Usage: update-local-base.sh checkout base-branch landed-commit [landed-commit ...]"
checkout=$1
base_branch=$2
shift 2
cd -- "$checkout"
base_reference="refs/heads/$base_branch"
tracking_reference="refs/remotes/origin/$base_branch"
git check-ref-format "$base_reference"

verify_checkout() {
  [ "$(git symbolic-ref --quiet HEAD)" = "$base_reference" ] ||
    stop_update "Expected $base_reference in $checkout. Leave the current branch in place."
}

verify_checkout
git fetch --no-tags --refmap= origin "$base_reference:$tracking_reference"
fetched_commit=$(git rev-parse --verify "$tracking_reference")
for landed_commit do
  resolved_commit=$(git rev-parse --verify --end-of-options "$landed_commit^{commit}")
  [ "$resolved_commit" = "$landed_commit" ] || stop_update "Supply the full landed commit identifier."
  git merge-base --is-ancestor "$landed_commit" "$fetched_commit" ||
    stop_update "The fetched base branch does not contain $landed_commit."
done

verify_checkout
git merge-base --is-ancestor HEAD "$fetched_commit" ||
  stop_update "Local commits prevent a fast-forward in $checkout."
git merge --ff-only --no-autostash --no-overwrite-ignore "$fetched_commit"
verify_checkout
local_commit=$(git rev-parse --verify HEAD)
remote_entry=$(git ls-remote --exit-code --refs origin "$base_reference")
remote_commit=$(printf '%s\n' "$remote_entry" | cut -f1)
[ "$local_commit" = "$fetched_commit" ] && [ "$local_commit" = "$remote_commit" ] ||
  stop_update "The local and remote tips differ. Fetch and verify again."
printf 'Verified %s in %s at %s\n' "$base_branch" "$checkout" "$local_commit"
printf 'Contains %s\n' "$@"
