import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { delimiter, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { workspaceRoot } from "@easter-review-desk/planner-tests/planner-tests"
import { githubApi } from "./github-api.ts"
import { releaseHistory, repositoryUrl, workspace } from "./history.ts"
import { runStep, workflow } from "./workflow.ts"

const publishNext = "Tag and publish the next version"
const publishMissing = "Publish the missing release of the latest tag"

// Keeps its releases in a file and refuses a second one for a tag, like GitHub. GH_DRAFT names the tag of a draft.
const gh = `#!/bin/sh
echo "$*" >> "$GH_CALLS"
touch "$GH_RELEASES"
case "$1 $2" in
  "release view")
    if [ -n "$GH_OUTAGE" ]; then echo "HTTP 503" >&2; exit 1; fi
    if [ "$3" = "$GH_DRAFT" ] && ! grep -q "^release delete" "$GH_CALLS"; then echo true; exit 0; fi
    if ! grep -Fxq "$3" "$GH_RELEASES"; then echo "release not found" >&2; exit 1; fi
    echo false ;;
  "release delete") ;;
  "release create")
    if grep -Fxq "$3" "$GH_RELEASES"; then echo "HTTP 422: Release.tag_name already exists" >&2; exit 1; fi
    cp "$4" "$GH_ARCHIVE"
    cat > "$GH_NOTES"
    echo "$3" >> "$GH_RELEASES" ;;
  *) exit 64 ;;
esac
`

const scenario = (version: string, messages: readonly string[], next?: string) => Effect.gen(function* () {
  const folder = yield* tempFolder
  const api = yield* githubApi
  const history = releaseHistory(folder, version, messages, next)
  const tools = join(folder, "tools")
  const releases = join(folder, "releases")
  const calls = join(folder, "calls")
  const notes = join(folder, "notes")
  const archive = join(folder, "archive")
  mkdirSync(tools)
  writeFileSync(join(tools, "gh"), gh, { mode: 0o755 })
  writeFileSync(calls, "")
  const env = {
    ...history.env, PATH: [tools, history.env.PATH].join(delimiter),
    GITHUB_ACTIONS: "true", GITHUB_ACTION: "release", GITHUB_REF: "refs/heads/main", GITHUB_REPOSITORY: "EggProject/easter-review-desk",
    GITHUB_API_URL: api.url, GITHUB_TOKEN: "fake-token", GH_RELEASES: releases, GH_CALLS: calls, GH_NOTES: notes, GH_ARCHIVE: archive,
  }
  const main = history.git(["rev-parse", "main"])
  const step = (name: string, extra: NodeJS.ProcessEnv = {}) =>
    Effect.promise(() => runStep(workflow, name, history.checkout, { ...env, ...extra }))
  return {
    ...history, api, main, step,
    tags: () => history.git(["tag", "--list"]).split("\n"),
    publishedByRepair: () => readFileSync(releases, "utf8"),
    repairCalls: () => readFileSync(calls, "utf8"),
    repairedNotes: () => readFileSync(notes, "utf8"),
    repairedArchive: () => readFileSync(archive, "utf8"),
  }
})

const cases = [
  { name: "a fix", from: "0.61.1", to: "0.61.2", messages: ["fix: preserve review marks"], notes: ["### Bug Fixes", "* preserve review marks"] },
  { name: "a feature", from: "0.61.1", to: "0.62.0", messages: ["feat: add review decisions"], notes: ["### Features", "* add review decisions"] },
  { name: "a performance improvement", from: "1.4.2", to: "1.4.3", messages: ["perf: load marks faster"], notes: ["### Performance Improvements"] },
  { name: "a revert", from: "0.61.1", to: "0.61.2", messages: ["revert: add review decisions\n\nPull request #17"], notes: ["### Reverts", "* add review decisions"] },
  { name: "a breaking change below 1.0", from: "0.61.1", to: "0.62.0", messages: ["feat!: replace the review format"], notes: ["BREAKING CHANGES", "* replace the review format"] },
  { name: "a breaking change of a type without releases", from: "0.61.1", to: "0.62.0", messages: ["docs!: drop the old manual"], notes: ["BREAKING CHANGES", "* drop the old manual"] },
  {
    name: "several pull requests in one push", from: "0.61.1", to: "0.62.0",
    messages: ["fix(web): keep the zoom (#601)", "docs: describe the zoom (#602)", "feat(server): sort reviews (#603)", "fix: close the panel (#604)"],
    notes: ["**server:** sort reviews", "**web:** keep the zoom", "close the panel", `[#604](${repositoryUrl}/issues/604)`],
  },
  {
    name: "a squash from the GitHub page that lists the branch commits", from: "0.61.1", to: "0.61.2",
    messages: ["fix: keep the zoom (#605)\n\n* feat: try another zoom\n\n* fix: keep the zoom"], notes: ["* keep the zoom"],
  },
]

it.live.each(cases)("releases $from as $to for $name", ({ from, to, messages, notes }) => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api, git, main } = yield* scenario(from, messages)
  const { status, output } = yield* step(publishNext)
  expect(status, output).toBe(0)
  expect(tags()).toEqual([`v${from}`, `v${to}`])
  expect(git(["rev-parse", `v${to}`, "main"]).split("\n")).toEqual([main, main])
  expect(api.releases).toHaveLength(1)
  const [release = ""] = api.releases
  expect(JSON.parse(release)).toMatchObject({ tag_name: `v${to}`, name: `v${to}`, prerelease: false })
  expect(release).toContain(`${repositoryUrl}/compare/v${from}...v${to}`)
  for (const note of notes) expect(release).toContain(note)
  // The release becomes visible only after its archive is there.
  expect(JSON.parse(release)).toMatchObject({ draft: true })
  expect(api.archives).toEqual([`${to} token= tagged files\n`])
  expect(api.published).toHaveLength(1)
  expect(JSON.parse(api.published.join(""))).toMatchObject({ draft: false })
  expect(api.requests.filter(request => !request.startsWith("GET "))).toHaveLength(3)
})))

it.live.each([
  { name: "fails", script: "exit 7", message: "exited with code 7" },
  { name: "leaves no archive", script: "true", message: "Missing apps/extension/.output/review-desk-chrome-extension.zip" },
])("pushes no tag when the build of the extension $name", ({ script, message }) => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api, land, git, checkout } = yield* scenario("0.61.1", [])
  land(["fix: preserve review marks"], { "package.json": workspace(script) })
  git(["-C", checkout, "pull", "--quiet"])
  const { status, output } = yield* step(publishNext)
  expect(status).toBe(1)
  expect(output).toContain(message)
  expect(tags()).toEqual(["v0.61.1"])
  expect(api.releases).toEqual([])
})))

it.live("publishes nothing without a releasable commit", () => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api } = yield* scenario("0.61.1", ["docs: revise the manual", "chore: tidy the fixtures", "updae skills"])
  const { status, output } = yield* step(publishNext)
  expect(status, output).toBe(0)
  expect(output).toContain("no new version is released")
  expect(tags()).toEqual(["v0.61.1"])
  expect(api.releases).toEqual([])
})))

it.live("leaves the release to the newer run when main has moved", () => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api, land } = yield* scenario("0.61.1", ["fix: preserve review marks"])
  land(["feat: add review decisions"])
  const { status, output } = yield* step(publishNext)
  expect(status, output).toBe(0)
  expect(output).toContain("is behind the remote one")
  expect(tags()).toEqual(["v0.61.1"])
  expect(api.releases).toEqual([])
})))

const stopped = ["feat(server): sort reviews (#603)", "fix: close the panel (#604)\n\nBREAKING CHANGE: the panel closes by itself"]

it.live("repairs a run that stopped behind its tag with the same notes", () => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api, repairedNotes } = yield* scenario("0.9.0", stopped)
  api.state.refuseReleases = true
  const failed = yield* step(publishNext)
  expect(failed.status).toBe(1)
  expect(tags()).toEqual(["v0.10.0", "v0.9.0"])
  const repair = yield* step(publishMissing)
  expect(repair.status, repair.output).toBe(0)
  const undated = (text: string) => text.replace(/\(\d{4}-\d{2}-\d{2}\)/u, "(date)")
  const [refused = ""] = api.refused
  expect(undated(refused)).toContain(`"body":${JSON.stringify(undated(repairedNotes()))}`)
})))

it.live("publishes a missing release once and nothing more in a repeated run", () => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api, publishedByRepair, repairCalls } = yield* scenario("0.61.1", stopped, "0.62.0")
  for (const name of [publishMissing, publishNext, publishMissing]) {
    const { status, output } = yield* step(name)
    expect(status, output).toBe(0)
  }
  expect(publishedByRepair()).toBe("v0.62.0\n")
  expect(repairCalls().match(/^release create .*$/gmu)).toEqual([
    expect.stringMatching(/^release create v0\.62\.0 \/.*\/review-desk-chrome-extension\.zip --verify-tag --title v0\.62\.0 --notes-file -$/u),
  ])
  expect(api.releases).toEqual([])
  expect(tags()).toEqual(["v0.61.1", "v0.62.0"])
})))

it.live("replaces the draft of a run that stopped during the upload", () => Effect.scoped(Effect.gen(function* () {
  const { step, tags, api, publishedByRepair, repairCalls } = yield* scenario("0.9.0", stopped)
  api.state.refuseUploads = true
  const failed = yield* step(publishNext)
  expect(failed.status).toBe(1)
  expect(tags()).toEqual(["v0.10.0", "v0.9.0"])
  expect(api.published).toEqual([])
  const repair = yield* step(publishMissing, { GH_DRAFT: "v0.10.0" })
  expect(repair.status, repair.output).toBe(0)
  expect(repairCalls()).toContain("release delete v0.10.0 --yes\nrelease create v0.10.0 ")
  expect(publishedByRepair()).toBe("v0.10.0\n")
})))

it.live("packs the files of the tag when main is ahead of it", () => Effect.scoped(Effect.gen(function* () {
  const { step, git, land, checkout, repairedArchive } = yield* scenario("0.61.1", stopped, "0.62.0")
  land(["docs: describe the marks"], { source: "newer files" })
  git(["-C", checkout, "pull", "--quiet"])
  const { status, output } = yield* step(publishMissing)
  expect(status, output).toBe(0)
  expect(repairedArchive()).toBe("0.62.0 token= tagged files\n")
  expect(git(["-C", checkout, "worktree", "list"]).split("\n")).toHaveLength(1)
})))

it.live("ignores newer tags that are not versions", () => Effect.scoped(Effect.gen(function* () {
  const { step, git, land, checkout, publishedByRepair } = yield* scenario("0.61.1", stopped, "0.62.0")
  land(["docs: describe the marks"])
  for (const tag of ["vnext", "v1.0.0-rc.1"]) git(["tag", tag, "main"])
  git(["-C", checkout, "pull", "--quiet", "--tags"])
  const { status, output } = yield* step(publishMissing)
  expect(status, output).toBe(0)
  expect(publishedByRepair()).toBe("v0.62.0\n")
})))

it.live("fails instead of publishing when GitHub cannot answer", () => Effect.scoped(Effect.gen(function* () {
  const { step, repairCalls } = yield* scenario("0.61.1", stopped, "0.62.0")
  const { status, output } = yield* step(publishMissing, { GH_OUTAGE: "1" })
  expect(status).toBe(1)
  expect(output).toContain("Cannot read the release of v0.62.0: HTTP 503")
  expect(repairCalls()).toBe("release view v0.62.0 --json isDraft --jq .isDraft\n")
})))

it.effect("repairs before it publishes and serializes the runs on main", () => Effect.sync(() => {
  expect(workflow).toContain("on:\n  push:\n    branches: [main]\n  workflow_dispatch:")
  expect(workflow).toContain("concurrency:\n  group: release-main\n  cancel-in-progress: false")
  expect(workflow).toContain("github.ref == 'refs/heads/main'")
  expect(workflow).toContain("permissions:\n      contents: write\n    steps:")
  expect(workflow).toContain("fetch-depth: 0\n          persist-credentials: false")
  expect(workflow).toContain(`name: ${publishMissing}\n        env:\n          GH_TOKEN: \${{ github.token }}\n        run: `)
  expect(workflow).toContain(`name: ${publishNext}\n        env:\n          GITHUB_TOKEN: \${{ github.token }}\n        run: `)
  expect(workflow).toContain("run: bun install --frozen-lockfile --ignore-scripts --filter ./ --filter @easter-review-desk/test-kit --filter @easter-review-desk/extension\n")
  expect(workflow.indexOf(publishMissing)).toBeLessThan(workflow.indexOf(publishNext))
}))

// Turbo hides an undeclared variable from a task, and the archive would silently keep the default version.
it.effect("passes the version of the release through Turbo to the archive", () => Effect.sync(() => {
  expect(JSON.parse(readFileSync(join(workspaceRoot, "turbo.json"), "utf8"))).toMatchObject({
    tasks: { "@easter-review-desk/extension#zip": { env: ["REVIEW_DESK_EXTENSION_VERSION"] } },
  })
}))
