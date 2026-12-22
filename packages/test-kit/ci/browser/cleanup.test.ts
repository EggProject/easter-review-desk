import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { basename, dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { vi } from "vitest"
import { retainEvidence, standaloneResults } from "../../../../scripts/browser/retain-evidence.ts"
import { buildImage, createNetwork, removeContainers, removeImage, Resources, temporaryImage } from "../../../../scripts/browser/docker-resources.ts"

const spawn = vi.hoisted(() => vi.fn<(command: string, args: string[]) => { status: number, stdout: string }>())
vi.mock("node:child_process", () => ({ spawnSync: spawn }))

it.effect("keeps new and changed evidence without copying the baseline or following links", () => Effect.sync(() => {
  const repository = mkdtempSync(join(tmpdir(), "cleanup-test-"))
  const checkout = join(repository, "checkout")
  const output = (folder: string) => join(folder, "docs/evidence/issue-1")
  try {
    for (const folder of [repository, checkout]) {
      mkdirSync(output(folder), { recursive: true })
      writeFileSync(join(output(folder), "unchanged.png"), "same")
      writeFileSync(join(output(folder), "changed.png"), "old")
    }
    expect(retainEvidence(checkout, repository)).toBeUndefined()
    writeFileSync(join(output(checkout), "changed.png"), "new")
    writeFileSync(join(output(checkout), "added.png"), "extra")
    const evidence = retainEvidence(checkout, repository)
    if (!evidence) throw new Error("Missing browser evidence")
    try {
      expect(existsSync(join(evidence, "issue-1/unchanged.png"))).toBe(false)
      expect(readFileSync(join(evidence, "issue-1/changed.png"), "utf8")).toBe("new")
      expect(readFileSync(join(evidence, "issue-1/added.png"), "utf8")).toBe("extra")
      expect(readFileSync(join(output(repository), "changed.png"), "utf8")).toBe("old")
    } finally {
      rmSync(dirname(evidence), { recursive: true })
    }
    symlinkSync(repository, join(output(checkout), "link"))
    expect(() => retainEvidence(checkout, repository)).toThrow("Invalid browser evidence")
  } finally {
    rmSync(repository, { recursive: true })
  }
}))

it.effect("retains Playwright failure traces and differences after removing the isolated checkout", () => Effect.sync(() => {
  const checkout = mkdtempSync(join(tmpdir(), "cleanup-test-"))
  let retained: string | undefined
  try {
    const results = standaloneResults(checkout, [])
    const output = results.command.at(-1)
    if (!output) throw new Error("Missing Playwright output")
    expect(results.command).toEqual(["--trace", "retain-on-failure", "--output", expect.stringMatching(/^\/repo\/browser-results-[^/]+$/)])
    const root = join(checkout, basename(output))
    writeFileSync(join(root, ".last-run.json"), "{}")
    expect(results.retain()).toBeUndefined()
    const failed = join(root, "inbox-failed")
    mkdirSync(failed)
    writeFileSync(join(failed, "trace.zip"), "trace")
    writeFileSync(join(failed, "view-diff.png"), "diff")
    const other = standaloneResults(checkout, ["--trace=on"])
    expect(other.command).toEqual(["--trace=on", "--output", expect.any(String)])
    expect(other.command.at(-1)).not.toBe(output)
    expect(other.retain()).toBeUndefined()
    retained = results.retain()
    if (!retained) throw new Error("Missing browser artifacts")
    rmSync(checkout, { recursive: true })
    expect(readFileSync(join(retained, "inbox-failed/trace.zip"), "utf8")).toBe("trace")
    expect(readFileSync(join(retained, "inbox-failed/view-diff.png"), "utf8")).toBe("diff")
    expect(existsSync(join(retained, ".last-run.json"))).toBe(false)
  } finally {
    if (retained) rmSync(dirname(retained), { recursive: true, force: true })
    rmSync(checkout, { recursive: true, force: true })
  }
}))

it.effect("uses one private output path and preserves explicit trace modes and suite filters", () => Effect.sync(() => {
  const checkout = mkdtempSync(join(tmpdir(), "cleanup-test-"))
  try {
    const original = join(checkout, "existing")
    writeFileSync(original, "untouched")
    const output: unknown = expect.stringMatching(/^\/repo\/browser-results-[^/]+$/)
    expect(standaloneResults(checkout, ["inbox", "--output", original, "--trace=off"]).command)
      .toEqual(["inbox", "--trace=off", "--output", output])
    expect(standaloneResults(checkout, ["inbox", "--trace", "on", "--output=/tmp/custom", "--grep", "match"]).command)
      .toEqual(["inbox", "--trace", "on", "--grep", "match", "--output", output])
    expect(readFileSync(original, "utf8")).toBe("untouched")
    for (const args of [["--output="], ["--output"], ["--output", "--trace=off"]]) {
      expect(() => standaloneResults(checkout, args)).toThrow("Missing Playwright output directory")
    }
  } finally {
    rmSync(checkout, { recursive: true, force: true })
  }
}))

it.effect.each(["success", "partial", "replaced", "missing", "ambiguous"] as const)(
  "removes a private network by verified ID when creation is %s",
  scenario => Effect.sync(() => {
    const name = "private-network"
    const identifier = "a".repeat(64)
    const replacement = "b".repeat(64)
    const removed: string[] = []
    let label = ""
    spawn.mockImplementation((command, args) => {
      expect(command).toBe("docker")
      expect(args[0]).toBe("network")
      if (args[1] === "create") {
        label = args[3] ?? ""
        expect(label).toMatch(/^review-desk-network=[a-f0-9-]{36}$/)
        expect(args).toEqual(["network", "create", "--label", label, name])
        return { status: scenario === "partial" || scenario === "missing" ? 1 : 0, stdout: identifier }
      }
      if (args[1] === "ls") {
        expect(args).toEqual(["network", "ls", "--no-trunc", "--format", "{{.ID}} {{.Name}}", "--filter", `label=${label}`])
        const stdout = scenario === "missing" ? "" : scenario === "replaced" ? `${replacement} ${name}`
          : scenario === "ambiguous" ? `${identifier} ${name}\n${replacement} ${name}` : `${identifier} ${name}`
        return { status: 0, stdout }
      }
      expect(args).toEqual(["network", "rm", identifier])
      removed.push(identifier)
      return { status: 0, stdout: "" }
    })
    const resources = new Resources()
    const run = () => { resources.use(() => { createNetwork(resources, name) }) }
    if (scenario === "success") run()
    else if (scenario === "missing" || scenario === "partial") expect(run).toThrow("docker network create")
    else expect(run).toThrow("Unverified Docker network")
    resources.close()
    expect(removed).toEqual(scenario === "success" || scenario === "partial" ? [identifier] : [])
  }),
)

it.effect("gives overlapping builds different identities and drops only owned tags and containers", () => Effect.sync(() => {
  const first = temporaryImage()
  const second = temporaryImage()
  const shared = "sha256:" + "a".repeat(64)
  const container = "c".repeat(64)
  const builders = new Set<string>()
  const tags = new Set<string>(["another-project:latest"])
  spawn.mockImplementation((command, args) => {
    expect(command).toBe("docker")
    expect(args).not.toContain("prune")
    const [noun, verb] = args
    const name = args.at(-1) ?? ""
    let stdout = ""
    if (noun === "buildx" && verb === "create") {
      expect(args).toContain("docker-container")
      builders.add(name)
    } else if (noun === "buildx" && verb === "build") {
      const tag = args[args.indexOf("--tag") + 1] ?? ""
      expect(builders.has(args[args.indexOf("--builder") + 1] ?? "")).toBe(true)
      expect(args).toContain(tag.replace(":", "="))
      tags.add(tag)
      stdout = "sha256:" + "d".repeat(64)
    } else if (noun === "buildx" && verb === "rm") {
      expect(builders.delete(name)).toBe(true)
    } else if (noun === "image" && verb === "ls") {
      if (tags.has(name)) stdout = shared
    } else if (noun === "image" && verb === "inspect") {
      stdout = shared + " linux/arm64" + (args[3]?.includes("Labels") ? " " + (name.split(":")[1] ?? "") : "")
    } else if (noun === "image" && verb === "rm") {
      expect(args).toEqual(["image", "rm", "--no-prune", first])
      tags.delete(name)
    } else if (noun === "container" && verb === "ls") {
      expect(name).toBe("label=run=one")
      stdout = container
    } else {
      expect(args).toEqual(["container", "rm", "--force", "--volumes", container])
    }
    return { status: 0, stdout }
  })
  expect(buildImage(first, "linux/arm64", ["-"])).toBe(shared)
  expect(buildImage(second, "linux/arm64", ["-"])).toBe(shared)
  expect(() => buildImage(second, "linux/arm64", ["-"])).toThrow("already exists")
  const resources = new Resources()
  resources.defer(() => { removeImage(first) })
  resources.defer(() => { removeContainers("run=one") })
  resources.close()
  resources.close()
  expect(builders.size).toBe(0)
  expect([...tags]).toEqual(["another-project:latest", second])
}))

it.effect("reports failed build and failed builder removal, then still releases the partial image", () => Effect.sync(() => {
  const reference = temporaryImage()
  const actions: string[][] = []
  spawn.mockImplementation((_command, args) => {
    actions.push(args)
    const status = args[0] === "buildx" && args[1] !== "create" ? 1 : 0
    return { status, stdout: args.includes("--filter") ? "partial" : "" }
  })
  const resources = new Resources()
  resources.defer(() => { removeImage(reference) })
  try {
    resources.use(() => buildImage(reference, "linux/arm64", ["-"]))
    throw new Error("Expected builder cleanup failure")
  } catch (error) {
    const config = /Retained BUILDX_CONFIG=(.+) to recover review-desk-/u.exec(String(error))?.[1]
    if (!config || !config.startsWith(join(tmpdir(), "review-buildx-"))) throw error
    try {
      expect(existsSync(config)).toBe(true)
      expect(String(error)).toMatch(/docker buildx build[\s\S]*docker buildx rm/)
    } finally {
      rmSync(config, { recursive: true })
    }
  }
  expect(actions.at(-1)).toEqual(["image", "rm", "--no-prune", reference])
}))
