import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readPullRequest } from "../../../../.github/scripts/commits/local-ci-status.ts"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect.each([
  { scenario: "commit-failed", state: "failure" },
  { scenario: "bad-plan", state: "error" },
])("publishes $state for $scenario against the tested head", ({ scenario, state }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  expect(fixture.merge().status).not.toBe(0)
  expect(fixture.calls()).toContain(`statuses/${fixture.head}`)
  expect(fixture.calls()).toContain("state=pending")
  expect(fixture.calls()).toContain(`state=${state}`)
  expect(fixture.calls()).not.toContain("state=success")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.report()).toContain(`"verdict": "${state}"`)
}), 25_000)

const request = { head: "a".repeat(40), target: "b".repeat(40), branch: "feature" }
const eligible = { state: "OPEN", mergeable: "UNKNOWN", isDraft: false, isCrossRepository: false,
  baseRefName: "main", headRefOid: request.head, baseRefOid: request.target, headRefName: request.branch }
const ready = { ...eligible, mergeable: "MERGEABLE" }

function scripted(responses: readonly unknown[]) {
  let reads = 0
  const sleeps: number[] = []
  return {
    read: () => {
      const response = responses[reads++]
      if (response instanceof Error) throw response
      return response
    },
    sleep: (milliseconds: number) => {
      sleeps.push(milliseconds)
      return Promise.resolve()
    },
    reads: () => reads,
    sleeps,
  }
}

it.effect.each([0, 1, 4, 12])("accepts MERGEABLE after %s UNKNOWN responses", (retries) => Effect.promise(async () => {
  const source = scripted([...Array.from({ length: retries }, () => eligible), ready])
  expect(await readPullRequest("17", source)).toEqual(request)
  expect(source.reads()).toBe(retries + 1)
  expect(source.sleeps).toEqual(Array<number>(retries).fill(5000))
}))

it.effect("times out on the thirteenth UNKNOWN", () => Effect.promise(async () => {
  const source = scripted(Array.from({ length: 13 }, () => eligible))
  await expect(readPullRequest("17", source)).rejects.toThrow("PR #17 mergeable UNKNOWN timed out after 12 retries")
  expect(source.reads()).toBe(13)
  expect(source.sleeps).toEqual(Array<number>(12).fill(5000))
}))

it.effect.each([
  { ...eligible, state: "CLOSED" }, { ...eligible, state: "MERGED" },
  { ...eligible, isDraft: true }, { ...eligible, isCrossRepository: true },
  { ...eligible, baseRefName: "other" }, { ...eligible, headRefName: "" },
  { ...eligible, headRefOid: "bad" }, { ...eligible, baseRefOid: "bad" },
  { ...eligible, mergeable: "CONFLICTING" }, { ...eligible, mergeable: undefined },
  { ...eligible, mergeable: null }, { ...eligible, mergeable: "other" },
  {}, null, [], new SyntaxError("malformed JSON"), new Error("GitHub CLI failed"),
].map((answer) => ({ answer })))("rejects ineligible or invalid response %# immediately", ({ answer }) => Effect.promise(async () => {
  const source = scripted([answer, ready])
  await expect(readPullRequest("17", source)).rejects.toThrow()
  expect(source.reads()).toBe(1)
  expect(source.sleeps).toEqual([])
}))

it.effect.each([
  { headRefOid: "c".repeat(40) }, { baseRefOid: "c".repeat(40) }, { headRefName: "other" },
])("rejects revision drift in both polling and rechecks %#", (change) => Effect.promise(async () => {
  for (const mergeable of ["UNKNOWN", "MERGEABLE"]) {
    const changed = { ...eligible, ...change, mergeable }
    const polling = scripted([eligible, changed, ready])
    await expect(readPullRequest("17", polling)).rejects.toThrow("changed; rerun local CI")
    expect(polling.reads()).toBe(2)
    expect(polling.sleeps).toEqual([5000])
    const recheck = scripted([changed, ready])
    await expect(readPullRequest("17", { ...recheck, expected: request })).rejects.toThrow("changed; rerun local CI")
    expect(recheck.reads()).toBe(1)
    expect(recheck.sleeps).toEqual([])
  }
}))

it.effect("stops a retry on conflict or interruption", () => Effect.promise(async () => {
  const conflict = scripted([eligible, { ...eligible, mergeable: "CONFLICTING" }, ready])
  await expect(readPullRequest("17", conflict)).rejects.toThrow("must be open, non-draft, mergeable")
  expect(conflict.reads()).toBe(2)
  expect(conflict.sleeps).toEqual([5000])
  const source = scripted([eligible, ready])
  const abort = new AbortController()
  await expect(readPullRequest("17", { ...source, signal: abort.signal, sleep: async (delay, signal) => {
    expect(signal).toBe(abort.signal)
    abort.abort(new Error("interrupted"))
    await source.sleep(delay)
  } })).rejects.toThrow("interrupted")
  expect(source.reads()).toBe(1)
  expect(source.sleeps).toEqual([5000])
}))

it.effect.each(["api-error", "invalid-json"])("protects GitHub credentials on %s", (scenario) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(scenario === "api-error" ? "request failed" : "invalid JSON")
    expect(result.stderr + result.stdout + fixture.calls()).not.toContain(fixture.credentials.GH_TOKEN)
    expect(fixture.calls().trim().split("\n")).toHaveLength(1)
  }), 25_000)
