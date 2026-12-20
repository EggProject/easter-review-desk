import { config } from "../config.ts"
import type { FeatureRegistration } from "../../../../apps/mcp/src/stdio/entry.ts"

function hasRegistration(module: unknown): module is { register: FeatureRegistration } {
  return typeof module === "object" && module !== null && "register" in module && typeof module.register === "function"
}

const { STDIO_FEATURE_MODULE, STDIO_PROJECT_ADDRESS, STDIO_FIXTURE_ADDRESS } = process.env
const fixture = URL.parse(STDIO_FIXTURE_ADDRESS ?? "")
if (!STDIO_FEATURE_MODULE || !STDIO_PROJECT_ADDRESS || fixture?.protocol !== `${config.fixtures.scheme}:` || fixture.hostname !== config.fixtures.host) {
  throw new Error("Expected a feature module, a project address and a loopback HTTP fixture")
}

const { startStdio } = await import("../../../../apps/mcp/src/stdio/entry.ts")
const module: unknown = await import(STDIO_FEATURE_MODULE)
if (!hasRegistration(module)) throw new Error("Expected the feature module to export register")

startStdio(module.register, (address, init, path) => {
  if (address !== STDIO_PROJECT_ADDRESS) throw new Error(`No HTTP fixture for ${address}`)
  const target = path === undefined ? fixture : new URL(path, fixture)
  if (target.origin !== fixture.origin) throw new Error(`No HTTP fixture for ${target.href}`)
  const headers = new Headers(init.headers)
  headers.set("x-stdio-project-address", address)
  return fetch(target, { ...init, headers, redirect: "error" })
})
