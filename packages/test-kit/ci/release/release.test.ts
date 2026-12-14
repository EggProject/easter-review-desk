import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Manifest } from "release-please"
import { tempFolder } from "../../src/effect/temp-folder.ts"
import { releaseHistory } from "./history.ts"
import { localScm } from "./local-scm.ts"

const repo = "https://github.com/release-fixture/review-desk"
const cases = [
  {
    name: "keeps 0.0.0 for non-release commits",
    from: "0.0.0", to: "0.0.0",
    messages: ["docs: revise the manual", "chore: tidy the fixtures", "unstructured message"],
    sections: [],
  },
  {
    name: "starts at 0.1.0 without a previous tag",
    from: "0.0.0", to: "0.1.0",
    messages: ["feat: add review decisions"],
    sections: ["### Features", "", "* add review decisions"],
  },
  {
    name: "bumps 1.0.0 to 1.0.1 for a fix",
    from: "1.0.0", to: "1.0.1",
    messages: ["fix: preserve review marks"],
    sections: ["### Bug Fixes", "", "* preserve review marks"],
  },
  {
    name: "bumps 0.1.0 to 0.2.0 for a feature",
    from: "0.1.0", to: "0.2.0",
    messages: ["feat: add review decisions"],
    sections: ["### Features", "", "* add review decisions"],
  },
  {
    name: "bumps 1.4.2 to 2.0.0 on breaking",
    from: "1.4.2", to: "2.0.0",
    messages: ["feat!: replace the review format"],
    sections: [
      "### ⚠ BREAKING CHANGES", "", "* replace the review format", "",
      "### Features", "", "* replace the review format",
    ],
  },
  {
    name: "logs an older merged fix once",
    from: "1.4.2", to: "1.4.3",
    messages: ["fix: recover a saved mark"],
    mergeTitle: "Merge pull request #42 from release-fixture/older-work",
    sections: ["### Bug Fixes", "", "* recover a saved mark"],
  },
]

it.effect.each(cases)("$name", (example) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const history = releaseHistory(folder, example.from)
    const shas = example.messages.map(message =>
      example.mergeTitle === undefined ? history.commit(message) : history.mergeOlderCommit(message, example.mergeTitle))
    const context = history.git(["log", "--topo-order", "--format=%h %cI %P %B", "main"])
    const diagnostic = `Expected ${example.from} to become ${example.to}. Git history:\n${context}`
    if (example.mergeTitle !== undefined) {
      expect(history.git(["show", "-s", "--format=%B", "main"]).trimEnd(), diagnostic).toBe(example.mergeTitle)
      expect(history.git(["rev-parse", "main^2"]).trim(), diagnostic).toBe(shas[0])
      expect(history.git(["rev-parse", "main^1"]).trim(), diagnostic)
        .toBe(history.git(["rev-parse", `v${example.from}`]).trim())
      expect(Number(history.git(["show", "-s", "--format=%ct", "main^2"])), diagnostic)
        .toBeLessThan(Number(history.git(["show", "-s", "--format=%ct", "main^1"])))
    }

    const github = yield* Effect.promise(() => localScm(folder))
    const manifest = yield* Effect.promise(() => Manifest.fromManifest(github, "main"))
    const candidates = yield* Effect.promise(() => manifest.buildPullRequests())
    const [candidate] = candidates
    expect(candidates, diagnostic).toHaveLength(example.from === example.to ? 0 : 1)
    expect(candidate?.version?.toString() ?? example.from, diagnostic).toBe(example.to)
    if (candidate === undefined) {
      expect(history.git(["status", "--short"]), diagnostic).toBe("")
      return
    }

    expect(candidate.headRefName, diagnostic).toBe("release-please--branches--main")
    expect(candidate.draft, diagnostic).toBe(false)
    const changes = yield* Effect.promise(() => github.buildChangeSet(candidate.updates, "main"))
    expect([...changes.keys()].sort(), diagnostic).toEqual([".release-please-manifest.json", "CHANGELOG.md", "package.json"])
    expect(changes.get("package.json")?.content, diagnostic)
      .toBe(JSON.stringify({ private: true, version: example.to }, null, 2) + "\n")
    expect(changes.get(".release-please-manifest.json")?.content, diagnostic)
      .toBe(JSON.stringify({ ".": example.to }, null, 2) + "\n")

    const sha = shas[0]
    if (sha === undefined) throw new Error(diagnostic)
    const link = ` ([${sha.slice(0, 7)}](${repo}/commit/${sha}))`
    const changelog = changes.get("CHANGELOG.md")?.content ?? ""
    const normalizeDate = /^(## .+ \()\d{4}-\d{2}-\d{2}(\))$/mu
    const versionHeading = example.from === "0.0.0"
      ? example.to
      : `[${example.to}](${repo}/compare/v${example.from}...v${example.to})`
    const sections = example.sections.map((line, index) =>
      index === example.sections.length - 1 ? line + link : line)
    expect(changelog.replace(normalizeDate, "$1YYYY-MM-DD$2").split("\n"), diagnostic).toEqual([
      "# Changelog",
      "",
      `## ${versionHeading} (YYYY-MM-DD)`,
      "",
      "",
      ...sections,
      "",
    ])

    for (const [file, { content }] of changes) {
      if (content === null) throw new Error(`Missing update for ${file}\n${diagnostic}`)
      writeFileSync(join(folder, file), content)
    }
    expect(history.git(["diff", "--", "bun.lock", "packages/test-kit/package.json"]), diagnostic).toBe("")
  })))
