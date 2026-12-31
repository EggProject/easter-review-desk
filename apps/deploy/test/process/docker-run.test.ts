import { spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { createInterface } from "node:readline"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { stubCalls, stubTools } from "../support/stubs.ts"
import { newBuilder } from "@easter-review-desk/image-build/image-build"
import { recoverDockerResources, runDockerTests } from "../docker/run.ts"

it.effect.each(["owned", "replaced"] as const)("recovers unfinished builds and Tailscale projects with %s images", state => Effect.sync(() => {
  stubTools({ platform: "", archive: "", build: state === "replaced" ? "replaced" : undefined })
  const records = mkdtempSync(join(tmpdir(), "records-test-"))
  const name = newBuilder()
  const project = newBuilder()
  for (const record of [`builder.${name}`, `image.${name}`, `tailscale.${project}`, "stack.foreign"]) {
    writeFileSync(join(records, record), "")
  }
  expect(() => { recoverDockerResources(records) }).toThrow("Invalid test resource: stack.foreign")
  expect(readdirSync(records)).toEqual(["stack.foreign"])
  expect(stubCalls()).toEqual([
    `docker buildx inspect ${name}`,
    `docker buildx rm ${name}`,
    `docker image ls --quiet --filter reference=review-desk-app:${name} --filter label=org.eggproject.review-desk.build=${name}`,
    ...(state === "owned" ? [`docker image rm --no-prune review-desk-app:${name}`] : []),
    `docker compose -p ${project} down --volumes --remove-orphans`,
  ])
}))

it.effect.each([0, 7])("returns worker status %i without Docker when no records remain", code => Effect.promise(async () => {
  stubTools({ platform: "", archive: "" })
  expect(await runDockerTests(["-e", `process.exitCode = ${String(code)}`])).toBe(code)
  expect(stubCalls()).toEqual([])
}))

it.effect.each(["success", "failure"] as const)("recovers an interrupted worker's stack on cleanup %s", outcome => Effect.promise(async () => {
  stubTools({ platform: "", archive: "", build: outcome === "failure" ? "compose" : undefined })
  const temporary = mkdtempSync(join(tmpdir(), "launcher-test-"))
  const worker = `
    import { makeStack } from "./test/docker/stack.ts"
    process.env.STUB_BUILD = ""
    const stack = await makeStack("interrupt", { DESK_PORT: "1", HTML_PORT: "2" })
    stack.compose("up", "-d", "--build", "--wait")
    console.log(stack.values.get("PROJECT_NAME") + " " + process.env.TMPDIR)
    process.stdin.resume()
  `
  const launcher = spawn(process.execPath, ["-e", `
    import { runDockerTests } from "./test/docker/run.ts"
    process.exitCode = await runDockerTests(["-e", ${JSON.stringify(worker)}])
  `], { env: { ...process.env, TMPDIR: temporary, COMPOSE_PROJECT_NAME: "unrelated", COMPOSE_FILE: "unrelated.yaml" } })
  const closed = once(launcher, "close")
  const lines = createInterface({ input: launcher.stdout })
  let errors = ""
  launcher.stderr.setEncoding("utf8").on("data", (chunk: string) => { errors += chunk })
  try {
    const first = await lines[Symbol.asyncIterator]().next()
    if (first.done) throw new Error(errors || "Worker did not start")
    const [, name, root] = /^(rd-[a-f0-9-]{36}) (.+)$/u.exec(first.value) ?? []
    if (!name || !root) throw new Error(first.value)
    expect(existsSync(root)).toBe(true)
    launcher.kill("SIGTERM")
    expect(await closed, errors).toEqual([1, null])
    expect(errors).toContain("Docker tests interrupted")
    expect(existsSync(root)).toBe(false)
    if (outcome === "failure") {
      const records = join(dirname(root), "records")
      expect(errors).toContain(records)
      expect(errors).toContain(name)
      expect(readdirSync(records)).toEqual([`stack.${name}`])
    } else expect(readdirSync(temporary)).toEqual([])
    const calls = stubCalls()
    expect(calls.filter(call => call.includes(" down "))).toEqual([`docker compose -p ${name} down --volumes --remove-orphans`])
    expect(calls.filter(call => call.startsWith("docker image rm"))).toEqual([
      `docker image rm --no-prune ${name}-app:local`,
      `docker image rm --no-prune ${name}-backup:local`,
    ])
    expect(calls.filter(call => call.startsWith("docker buildx rm"))).toHaveLength(1)
  } finally {
    launcher.stdin.end()
    await closed
    rmSync(temporary, { recursive: true, force: true })
  }
}))

it.effect("retains the run when Vitest exits before its Docker command", () => Effect.promise(async () => {
  stubTools({ platform: "", archive: "" })
  const temporary = mkdtempSync(join(tmpdir(), "launcher-test-"))
  const owner = newBuilder()
  const command = `
    process.on("SIGTERM", () => console.log("command interrupted"))
    process.stdin.resume()
    const parent = process.ppid
    if (parent <= 1) throw new Error("Missing worker")
    console.log("group " + parent)
    process.kill(parent, "SIGTERM")
  `
  const worker = `
    import { execFileSync } from "node:child_process"
    import { recordResource } from "./test/docker/records.ts"
    recordResource("image", "${owner}")
    execFileSync(process.execPath, ["-e", ${JSON.stringify(command)}], { stdio: "inherit" })
  `
  const launcher = spawn(process.execPath, ["-e", `
    import { runDockerTests } from "./test/docker/run.ts"
    process.exitCode = await runDockerTests(["-e", ${JSON.stringify(worker)}])
    console.log("launcher finished")
  `], { env: { ...process.env, TMPDIR: temporary } })
  const closed = once(launcher, "close")
  let errors = ""
  launcher.stderr.setEncoding("utf8").on("data", (chunk: string) => { errors += chunk })
  try {
    const lines: string[] = []
    for await (const line of createInterface({ input: launcher.stdout })) {
      lines.push(line)
      if (lines.includes("command interrupted") && lines.includes("launcher finished")) break
    }
    launcher.stdin.end()
    expect(await closed, errors).toEqual([1, null])
    expect(lines).toContain("command interrupted")
    expect(lines[0]).toMatch(/^group [0-9]+$/u)
    expect(errors).toContain(`Cannot confirm exit of Docker test ${String(lines[0])}`)
    const root = join(temporary, readdirSync(temporary)[0] ?? "")
    expect(errors).toContain(join(root, "records"))
    expect(existsSync(join(root, "scratch"))).toBe(true)
    expect(readdirSync(join(root, "records"))).toEqual([`image.${owner}`])
    expect(stubCalls()).toEqual([])
  } finally {
    launcher.stdin.end()
    await closed
    rmSync(temporary, { recursive: true, force: true })
  }
}))
