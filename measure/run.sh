#!/bin/bash
# run.sh <busy loops> <workers> [playwright arguments]
burners=$1; workers=$2; shift 2
pids=(); for ((i=0;i<burners;i++)); do (while :; do :; done) & pids+=($!); done
trap 'kill "${pids[@]}" 2>/dev/null' EXIT
echo "burners=$burners workers=$workers $(uname -m) cpus=$(nproc) commit=$(git -c safe.directory="$PWD" rev-parse --short HEAD)"
git -c safe.directory="$PWD" status --short --untracked-files=no
bun run browser theme-screens --workers="$workers" "$@" 2>&1 | tee run.log
status=${PIPESTATUS[0]}
artifacts=$(sed -n 's/^Browser artifacts //p' run.log)
if [[ -n $artifacts ]]; then python3 -I measure/steps.py "$artifacts"; fi
echo "exit $status"
exit "$status"
