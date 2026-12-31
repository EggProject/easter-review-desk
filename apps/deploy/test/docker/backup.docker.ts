import { login } from "@easter-review-desk/test-kit/browser/login"
import { spawn } from "node:child_process"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { Effect } from "effect"
import { dataFolder, seedReader } from "./postgres.ts"
import { decide, readItem, sendItem } from "./desk.ts"
import { composeFile, makeStack, snapshots, type Stack } from "./stack.ts"

const restoreDump = (database: string, directory: string) =>
  `PGPASSWORD="$(cat /run/secrets/postgres_password)" pg_restore --single-transaction --dbname=${database} ${directory}/snapshot/review_desk.dump`

// Restore into a new PostgreSQL volume and an empty media directory owned by PUID:PGID.
const restoreScript = [
  "restic restore latest --target /tmp/restore",
  restoreDump("review_desk", "/tmp/restore"),
  "cp -R /tmp/restore/data/media /data/media",
  'chown -R "$PUID:$PGID" /data',
].join(" && ")

describe("the backup service", () => {
  it.effect("takes a snapshot on start with the PostgreSQL dump and the media folder", () => Effect.promise(async () => {
    const stack = await makeStack("startup")
    onTestFinished(() => { stack.down() })
    stack.compose("up", "-d", "--build", "--wait")
    // resticker logs this line after the startup backup and before it schedules the next one.
    await waitForLog(stack, "Scheduling backup job according to cron expression.")
    const [first] = snapshots(stack)
    expect(first?.paths).toEqual(["/data/media", "/snapshot/review_desk.dump"])
    const listed = stack.compose("exec", "-T", "backup", "restic", "ls", "latest")
    expect(listed).toContain("/snapshot/review_desk.dump")
    expect(listed).toContain("/data/media")
    expect(stack.compose("logs", "--no-log-prefix", "backup")).toContain(`new cron: ${stack.values.get("BACKUP_CRON") ?? ""}`)
  }))

  it.effect("restores a consistent PostgreSQL dump while the app keeps writing", () => Effect.promise(async () => {
    const stack = await makeStack("consistent")
    onTestFinished(() => { stack.down() })
    const data = dataFolder(stack)
    let release: (() => void) | undefined
    try {
      stack.compose("up", "-d", "--build", "--wait")
      await waitForLog(stack, "Scheduling backup job according to cron expression.")
      const previous = snapshots(stack).map(({ id }) => id)
      const reader = seedReader(stack)
      release = await login(data, stack.desk, reader)
      const { reviewId } = await sendItem(stack.desk)
      await decide(stack.desk, reviewId)
      const state = { finished: false }
      const backup = new Promise<number | null>((resolve) => {
        spawn("docker", ["compose", "--env-file", stack.env, "-f", composeFile, "exec", "-T", "backup", "backup"], { env: stack.environment, stdio: "ignore" })
          .on("close", (code) => { state.finished = true; resolve(code) })
      })
      // Items go in, five at a time, for as long as the backup runs.
      const writes: PromiseSettledResult<unknown>[] = []
      for (let batch = 0; !state.finished; batch++) {
        writes.push(...await Promise.allSettled(Array.from({ length: 5 }, (_, index) => sendItem(stack.desk, `Párhuzamos ${String(batch)}-${String(index)}`))))
      }
      expect(await backup).toBe(0)
      expect(snapshots(stack).some(({ id }) => !previous.includes(id))).toBe(true)
      expect(writes.length).toBeGreaterThan(0)
      expect(writes.filter(({ status }) => status === "rejected")).toEqual([])
      stack.compose("exec", "-T", "backup", "restic", "restore", "latest", "--target", "/tmp/check")
      stack.compose("exec", "-T", "postgres", "createdb", "-U", "review_desk", "restore_check")
      stack.compose("exec", "-T", "backup", "sh", "-ec", restoreDump("restore_check", "/tmp/check"))
      expect(stack.compose("exec", "-T", "postgres", "psql", "-XAt", "-U", "review_desk", "-d", "restore_check",
        "-c", "SELECT review_id FROM review_decision").trim()).toBe(reviewId)
    } finally {
      release?.()
    }
  }))

  it.effect("keeps as many snapshots as RESTIC_FORGET_ARGS says", () => Effect.promise(async () => {
    const stack = await makeStack("retention", { RESTIC_FORGET_ARGS: "--keep-last 2 --prune" })
    onTestFinished(() => { stack.down() })
    stack.compose("up", "-d", "--build", "--wait")
    await waitForLog(stack, "Scheduling backup job according to cron expression.")
    for (let run = 0; run < 3; run++) stack.compose("exec", "-T", "backup", "backup")
    expect(snapshots(stack)).toHaveLength(2)
  }))

  it.effect("restores the latest snapshot into an empty data folder with item, mark and decision", () => Effect.promise(async () => {
    const stack = await makeStack("restore")
    onTestFinished(() => { stack.down() })
    const data = dataFolder(stack)
    let release: (() => void) | undefined
    try {
      stack.compose("up", "-d", "--build", "--wait")
      await waitForLog(stack, "Scheduling backup job according to cron expression.")
      const reader = seedReader(stack)
      release = await login(data, stack.desk, reader)
      const { reviewId } = await sendItem(stack.desk)
      await decide(stack.desk, reviewId)
      const saved = await readItem(stack.desk, reviewId)
      stack.compose("exec", "-T", "backup", "backup")
      stack.compose("down", "--volumes")
      const empty = join(mkdtempSync(join(tmpdir(), "rd-restored-")), "data")
      const restored = await makeStack("restore", { PROJECT_NAME: stack.values.get("PROJECT_NAME") ?? "",
        APP_IMAGE: stack.values.get("APP_IMAGE") ?? "", BACKUP_IMAGE: stack.values.get("BACKUP_IMAGE") ?? "", DATA_DIR: empty, BACKUP_DIR: stack.values.get("BACKUP_DIR") ?? "",
        DESK_PORT: stack.values.get("DESK_PORT") ?? "", HTML_PORT: stack.values.get("HTML_PORT") ?? "" })
      restored.compose("up", "-d", "--wait", "postgres")
      restored.compose("run", "--rm", "--no-deps", "--entrypoint", "sh",
        "-e", `PUID=${restored.values.get("PUID") ?? ""}`, "-e", `PGID=${restored.values.get("PGID") ?? ""}`, "backup", "-ec", restoreScript)
      restored.compose("up", "-d", "--wait")
      release()
      release = await login(empty, restored.desk, reader)
      expect(await readItem(restored.desk, reviewId)).toEqual(saved)
    } finally {
      release?.()
    }
  }))

  it.effect("logs an error and takes no snapshot with a wrong restic password", () => Effect.promise(async () => {
    const stack = await makeStack("password")
    onTestFinished(() => { stack.down() })
    stack.compose("up", "-d", "--build", "--wait")
    await waitForLog(stack, "Scheduling backup job according to cron expression.")
    const before = snapshots(stack).length
    const wrong = stack.attempt("run", "--rm", "--no-deps", "-e", "RESTIC_PASSWORD=not-the-password", "-e", "BACKUP_CRON=0 0 3 * * *", "backup")
    expect(wrong.status).not.toBe(0)
    expect(wrong.output).toContain("wrong password")
    expect(snapshots(stack)).toHaveLength(before)
  }))
})

// Follows the service log until the line appears: the wait ends on the log event itself.
async function waitForLog(stack: Stack, line: string) {
  await new Promise<void>((resolve, reject) => {
    const follow = spawn("docker", ["compose", "--env-file", stack.env, "-f", composeFile, "logs", "--follow", "--no-log-prefix", "backup"], { env: stack.environment })
    let output = ""
    follow.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString()
      if (output.includes(line)) { follow.kill(); resolve() }
    })
    follow.on("close", () => { if (!output.includes(line)) reject(new Error(`backup log ended without: ${line}\n${output}`)) })
  })
}
