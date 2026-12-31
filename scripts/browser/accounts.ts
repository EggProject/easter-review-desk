import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { openSession } from "@easter-review-desk/browser-harness/browser/login"

const server = fileURLToPath(new URL("../../apps/server/", import.meta.url))

export function seedBrowserUser(input: string) {
  return execFileSync("bun", ["run", "--silent", "test:seed-browser-user"], { cwd: server, input, encoding: "utf8" }).trim()
}

export function createReader(dataFolder: string, origin: string) {
  const user = { email: randomUUID() + "@example.invalid", password: randomUUID() }
  seedBrowserUser(JSON.stringify({ dataFolder, origin, ...user }))
  return user
}

export function login(dataFolder: string, origin: string, user = createReader(dataFolder, origin)) {
  return openSession(origin, user)
}
