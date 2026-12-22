import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { afterEach, vi } from "vitest"
import { makeStack } from "../docker/stack.ts"
import { stubCalls, stubTools } from "../support/stubs.ts"

afterEach(() => { vi.unstubAllEnvs() })

it.effect.each(["owned", "replaced"] as const)("isolates Compose and removes only owned tags when images are %s", state => Effect.promise(async () => {
  stubTools({ platform: "", archive: "", build: state === "replaced" ? "replaced" : undefined })
  for (const key of ["COMPOSE_PROJECT_NAME", "PROJECT_NAME", "APP_IMAGE", "BACKUP_IMAGE", "DATA_DIR"]) vi.stubEnv(key, "foreign")
  const ports = { DESK_PORT: "1", HTML_PORT: "2" }
  const first = await makeStack("stub", ports)
  const second = await makeStack("stub", ports)
  const project = first.environment.COMPOSE_PROJECT_NAME
  if (!project) throw new Error("Missing isolated Compose project")
  expect(project).toBe(first.values.get("PROJECT_NAME"))
  expect(project).not.toBe(second.environment.COMPOSE_PROJECT_NAME)
  for (const key of first.values.keys()) expect(first.environment[key]).toBeUndefined()
  const label = `org.eggproject.review-desk.build=${project}`
  const overlay = join(dirname(first.env), "labels.json")
  const service = { build: { labels: [label] }, pull_policy: "never" }
  expect(JSON.parse(readFileSync(overlay, "utf8"))).toEqual({ services: { app: service, backup: service } })
  first.compose("up", "--build", "--wait")
  first.down()
  const calls = stubCalls()
  expect(calls.some(call => call.includes(`-f ${overlay} up --no-build --wait`))).toBe(true)
  expect(calls.some(call => call.endsWith(" down --volumes"))).toBe(true)
  for (const image of [`${project}-app:local`, `${project}-backup:local`]) {
    expect(calls).toContain(`docker image ls --quiet --filter reference=${image} --filter label=${label}`)
  }
  expect(calls.filter(call => call.startsWith("docker image rm "))).toEqual(state === "replaced" ? [] : [
    `docker image rm --no-prune ${project}-app:local`,
    `docker image rm --no-prune ${project}-backup:local`,
  ])
}))
