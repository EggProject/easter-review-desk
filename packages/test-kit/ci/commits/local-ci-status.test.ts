import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { writeFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout } from "node:timers/promises"
import { vi } from "vitest"
import { ghJson, isLabels, publishStatus, readPullRequest } from "../../../../.github/scripts/commits/local-ci-status.ts"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"

it.effect.each([undefined, ""])("reports the status recipe without credentials for token %#", (token) =>
  Effect.promise(async () => {
    vi.stubEnv("REVIEW_DESK_CI_STATUS_TOKEN", token)
    vi.stubEnv("GH_TOKEN", "fake-owner-token")
    try {
      await expect(publishStatus("a".repeat(40), "run", "pending")).rejects.toEqual(
        new Error('Set the repository commit-status credential with REVIEW_DESK_CI_STATUS_TOKEN="$(gh auth token)"'),
      )
    } finally {
      vi.unstubAllEnvs()
    }
  }))

it.effect.each([
  { scenario: "commit-failed", state: "failure" },
  { scenario: "bad-plan", state: "error" },
])("publishes $state for $scenario against the tested head", ({ scenario, state }) => withProcessFixture((root) => {
  const fixture = localCiFixture(root, scenario)
  expect(fixture.diagnostic().status).not.toBe(0)
  expect(fixture.calls()).toContain(`statuses/${fixture.head}`)
  expect(fixture.calls()).toContain("state=pending")
  expect(fixture.calls()).toContain(`state=${state}`)
  expect(fixture.calls()).not.toContain("state=success")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.report()).toContain(`"verdict": "${state}"`)
}))

const request = { head: "a".repeat(40), target: "b".repeat(40), branch: "feature" }
const eligible = { state: "OPEN", mergeable: "UNKNOWN", isDraft: false, isCrossRepository: false,
  baseRefName: "main", headRefOid: request.head, baseRefOid: request.target, headRefName: request.branch, labels: [] }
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
  expect(await readPullRequest("17", source)).toEqual({ ...request, initialTarget: request.target })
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

it.effect("accepts a label list and nothing else", () => Effect.sync(() => {
  for (const value of [[], [{ name: "path-leak" }], [{ id: "1", name: "area/ci", color: "000000" }, { name: "" }]]) {
    expect(isLabels(value), JSON.stringify(value)).toBe(true)
  }
  for (const value of [undefined, null, 1, "path-leak", {}, { name: "path-leak" }, [null], ["path-leak"], [[]], [{}],
    [{ name: 1 }], [{ name: "area/ci" }, { title: "path-leak" }]]) {
    expect(isLabels(value), JSON.stringify(value)).toBe(false)
  }
}))

it.effect.each(["MERGEABLE", "UNKNOWN"])("refuses a %s pull request with the label path-leak", (mergeable) => Effect.promise(async () => {
  const source = scripted([{ ...ready, mergeable, labels: [{ name: "area/ci" }, { name: "path-leak" }] }, ready])
  await expect(readPullRequest("17", source)).rejects.toThrow("PR #17 has the label path-leak")
  expect(source.reads()).toBe(1)
  expect(source.sleeps).toEqual([])
}))

it.effect.each([undefined, null, "path-leak", [null], [{}], [{ name: 1 }]].map((labels) => ({ labels })))(
  "refuses the unreadable labels value %#", ({ labels }) => Effect.promise(async () => {
    const source = scripted([{ ...ready, labels }, ready])
    await expect(readPullRequest("17", source)).rejects.toThrow("PR #17 has no readable list of labels")
    expect(source.reads()).toBe(1)
  }))

it.effect.each(["path-leak", "path-leak-later"])("merges no pull request in the %s scenario", (scenario) =>
  withProcessFixture((root) => {
    const fixture = localCiFixture(root, scenario)
    const result = fixture.merge()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain("PR #17 has the label path-leak")
    expect(fixture.calls()).not.toContain('["gh","pr","merge"')
    expect(fixture.calls()).toContain("headRefName,headRefOid,labels")
  }))

it.effect("accepts an advancing main during polling and rechecks", () => Effect.promise(async () => {
  const moved = { ...ready, baseRefOid: "c".repeat(40) }
  const expected = { ...request, target: moved.baseRefOid, initialTarget: request.target }
  expect(await readPullRequest("17", scripted([eligible, moved]))).toEqual(expected)
  expect(await readPullRequest("17", { ...scripted([moved]), expected: request })).toEqual(expected)
}))

it.effect.each([
  { headRefOid: "c".repeat(40) }, { headRefName: "other" },
])("rejects revision drift in both polling and rechecks %#", (change) => Effect.promise(async () => {
  for (const mergeable of ["UNKNOWN", "MERGEABLE"]) {
    const changed = { ...eligible, ...change, mergeable }
    const polling = scripted([eligible, changed, ready])
    await expect(readPullRequest("17", polling)).rejects.toThrow("changed; rerun the check")
    expect(polling.reads()).toBe(2)
    expect(polling.sleeps).toEqual([5000])
    const recheck = scripted([changed, ready])
    await expect(readPullRequest("17", { ...recheck, expected: request })).rejects.toThrow("changed; rerun the check")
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
  }))

vi.mock("node:timers/promises", async importOriginal => ({
  ...await importOriginal<typeof import("node:timers/promises")>(),
  setTimeout: vi.fn().mockResolvedValue(undefined),
}))

const graphql = "GraphQL: Something went wrong while executing your query"

it.effect.each([
  { args: ["pr", "view", "447"], error: graphql, attempts: 2 },
  { args: ["api", "repos/a/b"], error: "HTTP 503", attempts: 2 },
  { args: ["api", "issues", "-f", "state=open", "--method", "GET"], error: "HTTP 503", attempts: 2 },
  { args: ["api", "issues", "-XGET", "--method", "PATCH"], error: "HTTP 503", attempts: 1 },
  { args: ["api", "-X", "GET", "user"], error: "gh: bad gateway (HTTP 502)", attempts: 2 },
  { args: ["release", "view"], error: "connection reset by peer", attempts: 2 },
  { args: ["pr", "list"], error: "HTTP 500", attempts: 4 },
  { args: ["pr", "view"], error: graphql + " due to bad input", attempts: 1 },
  { args: ["pr", "view"], error: graphql + ". Please include `AB:12` when reporting this issue.", attempts: 2 },
  { args: ["api", "user"], error: "gh: connection refused (HTTP 403)", attempts: 1 },
  { args: ["pr", "view"], error: "GraphQL: unexpected EOF", attempts: 1 },
  { args: ["pr", "view"], error: "gh: Something went wrong while executing your query", attempts: 2 },
  { args: ["pr", "view"], error: "GraphQL: Forbidden", attempts: 1 },
  { args: ["pr", "merge", "447"], error: graphql, attempts: 1 },
  { args: ["release", "create"], error: "HTTP 503", attempts: 1 },
  { args: ["api", "--method", "POST", "statuses"], error: "HTTP 503", attempts: 1 },
  { args: ["api", "issues", "-f", "title=test"], error: "HTTP 502", attempts: 1 },
  { args: ["api", "graphql", "-f", "query=mutation { createIssue }"], error: graphql, attempts: 1 },
])("limits retries for $args on $error", ({ args, error, attempts }) => withProcessFixture(async root => {
  const calls = join(root, "calls")
  writeFileSync(join(root, "gh"), `#!/bin/sh
if [ -f "$CALLS" ] && [ "$ALWAYS" = no ]; then
  echo call >> "$CALLS"
  echo '{"ok":true}'
else
  echo call >> "$CALLS"
  echo "$ERROR" >&2
  exit 1
fi
`, { mode: 0o755 })
  vi.mocked(setTimeout).mockClear()
  const response = ghJson(args, { PATH: root, CALLS: calls, ERROR: error, ALWAYS: attempts === 4 ? "yes" : "no" })
  if (attempts === 2) await expect(response).resolves.toEqual({ ok: true })
  else await expect(response).rejects.toThrow(error)
  expect(readFileSync(calls, "utf8")).toBe("call\n".repeat(attempts))
  expect(vi.mocked(setTimeout).mock.calls.map(([delay]) => delay)).toEqual([5000, 15000, 30000].slice(0, attempts - 1))
}))

it.effect("interrupts a transient PR read before another attempt", () => withProcessFixture(async root => {
  const controller = new AbortController()
  const calls = join(root, "calls")
  writeFileSync(join(root, "gh"), `#!/bin/sh
echo call >> "$CALLS"
echo "${graphql}" >&2
exit 1
`, { mode: 0o755 })
  vi.mocked(setTimeout).mockImplementationOnce(() => {
    controller.abort(new Error("interrupted"))
    return Promise.resolve()
  })
  await expect(ghJson(["pr", "view", "447"], { PATH: root, CALLS: calls }, controller.signal)).rejects.toThrow("interrupted")
  expect(readFileSync(calls, "utf8")).toBe("call\n")
}))
