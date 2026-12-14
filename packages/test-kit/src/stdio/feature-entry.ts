import { startStdio } from "../../../../apps/mcp/src/stdio/entry.ts"
import type { FeatureRegistration } from "../../../../apps/mcp/src/stdio/entry.ts"

function hasRegistration(module: unknown): module is { register: FeatureRegistration } {
  return typeof module === "object" && module !== null && "register" in module && typeof module.register === "function"
}

const { STDIO_FEATURE_MODULE, STDIO_PROJECT_ADDRESS, STDIO_FIXTURE_ADDRESS } = process.env
const fixture = URL.parse(STDIO_FIXTURE_ADDRESS ?? "")
if (!STDIO_FEATURE_MODULE || !STDIO_PROJECT_ADDRESS || fixture?.protocol !== "http:" || fixture.hostname !== "127.0.0.1") {
  throw new Error("Expected a feature module, a project address and a loopback HTTP fixture")
}

const module: unknown = await import(STDIO_FEATURE_MODULE)
if (!hasRegistration(module)) throw new Error("Expected the feature module to export register")

startStdio(module.register, (address, init) => {
  if (address !== STDIO_PROJECT_ADDRESS) throw new Error(`No HTTP fixture for ${address}`)
  const headers = new Headers(init.headers)
  headers.set("x-stdio-project-address", address)
  return fetch(fixture, { ...init, headers, redirect: "error" })
})
