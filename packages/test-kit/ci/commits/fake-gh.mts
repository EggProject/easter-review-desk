import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs"

const args = process.argv.slice(2)
const [group, action, selector] = args
appendFileSync("calls", `${JSON.stringify(args)}\n`)

function show(file: string): void {
  process.stdout.write(readFileSync(file, "utf8"))
}

function refuse(reason: string): never {
  console.error(reason)
  process.exit(1)
}

if (group === "pr" && action === "view") {
  show(args.includes("state,mergeCommit") ? "merged.json" : "pr.json")
} else if (group === "run" && action === "list") {
  const head = args[args.indexOf("--commit") + 1]
  if (head === undefined || !/^[0-9a-f]{40}$/u.test(head)) {
    refuse("expected a full SHA filter")
  }
  const file = `runs-${head}.json`
  if (existsSync(file)) {
    show(file)
  } else {
    console.log("[]")
  }
} else if (group === "run" && action === "view" && selector === "81") {
  show("run.json")
} else if (group === "pr" && action === "merge") {
  const head = readFileSync("head-at-merge", "utf8")
  // The fake keeps a target SHA so the test can observe whether the guard allowed a merge.
  const expected = ["pr", "merge", "17", "--merge", "--body", "", "--match-head-commit", head]
  if (JSON.stringify(args) !== JSON.stringify(expected)) {
    refuse("head SHA did not match or merge flags were incorrect")
  }
  writeFileSync("target", readFileSync("merge-sha", "utf8"))
} else if (group === "api" && action === `repos/{owner}/{repo}/commits/${readFileSync("merge-sha", "utf8")}`) {
  show("commit.json")
} else {
  refuse(`unexpected gh call ${JSON.stringify(args)}`)
}
