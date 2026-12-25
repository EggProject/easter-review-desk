#!/bin/bash
# run.sh <spec variant> <burners> <workers> <repeat>
cp "measure/$1.txt" packages/test-kit/browser/theme-screens/html.spec.ts
pids=(); for ((i=0;i<$2;i++)); do (while :; do :; done) & pids+=($!); done
trap 'kill "${pids[@]}" 2>/dev/null' EXIT
echo "variant=$1 burners=$2 workers=$3 repeat=$4 $(uname -m) cpus=$(nproc)"
bun run browser theme-screens --grep "(klasszikus|eggproject)-(light|dark) jeloles-html-kep" --repeat-each="$4" --workers="$3" 2>&1 | tee run.log
status=${PIPESTATUS[0]}
folder=$(sed -n 's/^Browser evidence //p' run.log)
if [[ $1 == measure-* ]]; then python3 measure/sum.py "$folder/measure"; fi
echo "exit $status"
