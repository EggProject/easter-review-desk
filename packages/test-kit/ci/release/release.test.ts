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
    name: "bumps 1.4.2 to 1.4.3 for a performance improvement",
    from: "1.4.2", to: "1.4.3",
    messages: ["perf: load review marks faster"],
    sections: ["### Performance Improvements", "", "* load review marks faster"],
  },
  {
    name: "bumps 0.1.0 to 0.2.0 on breaking",
    from: "0.1.0", to: "0.2.0",
    messages: ["feat!: replace the review format"],
    sections: [
      "### ⚠ BREAKING CHANGES", "", "* replace the review format", "",
      "### Features", "", "* replace the review format",
    ],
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
    name: "logs an older rebase-merged fix once without a pull request title entry",
    from: "1.4.2", to: "1.4.3",
    messages: ["fix: recover a saved mark"],
    pullRequestTitle: "feat: recover a saved mark from the pull request",
    sections: ["### Bug Fixes", "", "* recover a saved mark"],
  },
]

it.effect.each(cases)("$name", (example) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const history = releaseHistory(folder, example.from, example.messages, example.pullRequestTitle !== undefined)
    const originalShas = history.originals
    const context = history.git(["log", "--date-order", "--format=%H %aI %cI %P %B", "main"])
    const diagnostic = `Expected ${example.from} to become ${example.to}. Git history:\n${context}`
    const sha = context.slice(0, context.indexOf(" "))
    if (example.pullRequestTitle !== undefined) {
      const [original] = originalShas
      if (original === undefined) throw new Error(diagnostic)
      expect(sha, diagnostic).not.toBe(original)
      const [release = "", before = "", replayed = ""] = history.git([
        "log", "--no-walk=unsorted", "-z", "--format=%H%n%P%n%at%n%ct%n%B", `refs/tags/v${example.from}`, original, sha,
      ]).split("\0")
      const [releaseSha, , , releaseDate] = release.split("\n")
      const [, , originalAuthor, originalDate] = before.split("\n")
      const [replayedSha, parents, replayedAuthor, replayedDate, ...message] = replayed.split("\n")
      expect([replayedSha, parents], diagnostic).toEqual([sha, releaseSha])
      expect(message.join("\n").trimEnd(), diagnostic).toBe(example.messages[0])
      expect(replayedAuthor, diagnostic).toBe(originalAuthor)
      expect(Number(originalDate), diagnostic).toBeLessThan(Number(releaseDate))
      expect(Number(replayedDate), diagnostic).toBeGreaterThan(Number(releaseDate))
    }

    const github = yield* Effect.promise(() =>
      localScm(folder, example.pullRequestTitle === undefined ? undefined : {
        sha,
        mergeCommitOid: sha,
        number: 42,
        baseBranchName: "main",
        headBranchName: "older-work",
        title: example.pullRequestTitle,
        body: "",
        labels: [],
        files: [],
      }))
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

    const link = ` ([${sha.slice(0, 7)}](${repo}/commit/${sha}))`
    const changelog = changes.get("CHANGELOG.md")?.content ?? ""
    if (example.pullRequestTitle !== undefined) {
      expect(changelog, diagnostic).not.toContain(example.pullRequestTitle.replace(/^feat: /u, ""))
    }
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
