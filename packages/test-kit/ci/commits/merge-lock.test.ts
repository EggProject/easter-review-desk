import { expect, it } from "@effect/vitest"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { localCiFixture, withProcessFixture } from "./process-fixture.ts"
import { expectSquash } from "./squash.ts"

it.effect.each(["empty", "mismatched", "multiple", "invalid"])("leaves an %s lock intact", scenario => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  const { lock } = fixture
  mkdirSync(lock, { recursive: true, mode: 0o700 })
  if (scenario === "invalid") writeFileSync(join(lock, "0"), "0")
  if (scenario === "mismatched") writeFileSync(join(lock, "2147483647"), "1")
  if (scenario === "multiple") {
    writeFileSync(join(lock, "2147483647"), "2147483647")
    writeFileSync(join(lock, "other"), "other")
  }
  const before = readdirSync(lock)
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(readdirSync(lock)).toEqual(before)
}))

it.effect.each([
  { phase: "acquisition", after: 'writeFileSync(next, owner, { flag: "wx", mode: 0o600 })', remaining: [".next"] },
  { phase: "legacy takeover", after: "renameSync(lock, retired)", remaining: [".next", ".retired"] },
  { phase: "PID takeover", after: "renameSync(next, lock)", remaining: [""] },
  { phase: "cleanup", after: "unlinkSync(lock)", remaining: [] },
])("recovers after SIGKILL during $phase", ({ phase, after, remaining }) =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "lock-interruption")
    const { lock } = fixture
    const lockFiles = () => ["", ".next", ".retired"].filter(suffix => existsSync(lock + suffix))
    if (phase === "legacy takeover" || phase === "PID takeover") {
      const dead = spawnSync(process.execPath, ["-e", "process.exit(0)"])
      expect(dead.status).toBe(0)
      if (phase === "legacy takeover") fixture.holdLock(dead.pid)
      else {
        mkdirSync(dirname(lock), { recursive: true, mode: 0o700 })
        writeFileSync(lock, String(dead.pid))
      }
    }

    const child = fixture.interruptLock(after)
    expect(child.signal, child.stderr).toBe("SIGKILL")
    expect(lockFiles()).toEqual(remaining)
    if (phase === "PID takeover") expect(readFileSync(lock, "utf8")).toBe(String(child.pid))
    else expect(fixture.locked()).toBe(false)

    const recovery = fixture.merge()
    expect(recovery.status, recovery.stderr).toBe(0)
    expectSquash(fixture)
    expect(fixture.locked()).toBe(false)
    expect(lockFiles()).toEqual([])
  }))

it.effect("reclaims a dead owner's lock and releases it after merging", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  const exited = spawnSync(process.execPath, ["-e", "process.exit(0)"])
  expect(exited.status).toBe(0)
  fixture.holdLock(exited.pid)
  const result = fixture.merge()
  expect(result.status, result.stderr).toBe(0)
  expectSquash(fixture)
  expect(fixture.locked()).toBe(false)
}))

it.effect("leaves a live owner's PID file intact", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  const { lock } = fixture
  mkdirSync(dirname(lock), { recursive: true, mode: 0o700 })
  writeFileSync(lock, String(process.pid))
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(readFileSync(lock, "utf8")).toBe(String(process.pid))
}))

it.effect("leaves a live owner's lock intact", () => withProcessFixture(root => {
  const fixture = localCiFixture(root, "no-install")
  fixture.holdLock(process.pid)
  const result = fixture.merge()
  expect(result.status).toBe(1)
  expect(result.stderr).toContain("could not acquire the exclusive merge lock")
  expect(fixture.calls()).not.toContain('["gh","pr","merge"')
  expect(fixture.locked()).toBe(true)
}))

it.effect("uses nested state, a renamed planner check and two browser groups on first acquisition", () =>
  withProcessFixture(root => {
    const fixture = localCiFixture(root, "nested-state")
    const result = fixture.merge()
    expect(result.status, result.stderr).toBe(0)
    expectSquash(fixture)
    expect(fixture.calls()).toContain('"planner-files"')
    const groups = fixture.calls().split("\n").filter(line => line.startsWith('["bun","run","browser"'))
    expect(groups).toHaveLength(3)
    const matrix = groups.slice(0, -1).join("\n")
    for (const suite of ["ci-browser-smoke", "html-anchor", "image-pair", "inbox", "video-marks"]) {
      expect(matrix).toContain(suite)
    }
    expect(groups.at(-1)).toContain("ci-browser-smoke")
    expect(existsSync(join(root, "private/storage/guard.sqlite"))).toBe(true)
    expect(fixture.locked()).toBe(false)
  }))
