import { config as settings } from "../../src/config.ts"
import { expect, it } from "@effect/vitest"
import { ConflictingAuthority, requestTrust } from "../../src/runtime/request-trust.ts"

it.each(["0.0.0.0", "::", "192.0.2.1", "desk.example", "2001:db8::1"])("binds %s to the allocated port", async (host) => {
  const trust = requestTrust({ host, port: 0, dataFolder: "." }, 41321)
  if (trust instanceof ConflictingAuthority) throw trust
  const { check } = trust
  const request = (authority?: string) => new Request("http://localhost:41321/", {
    headers: authority === undefined ? {} : { host: authority },
  })
  for (const name of settings.aliases) {
    expect(check(request(`${name}:41321`))).toBe("/")
  }
  if (host !== "0.0.0.0" && host !== "::") {
    expect(check(request(`${host.includes(":") ? `[${host}]` : host}:41321`))).toBe("/")
  }
  for (const invalid of [undefined, "", "0.0.0.0:41321", "[::]:41321", "localhost:0", "localhost",
    "localhost:41321/path", "localhost:65536", "user@localhost:41321", "localhost:41321, localhost:41321"]) {
    const result = check(request(invalid))
    if (!(result instanceof Response)) throw new Error("Untrusted Host reached dispatch")
    expect(result.status).toBe(403)
    expect(await result.text()).toBe('{"_tag":"RequestRefused","reason":"UntrustedHost"}')
  }
})

it.each([
  { htmlOrigin: "http://127.0.0.1:41321" },
  { htmlOrigin: "http://[::1]:41321" },
  { htmlOrigin: "https://localhost:41321" },
  { deskOrigin: "https://localhost:41321" },
  { deskOrigin: "https://desk.example", htmlOrigin: "http://desk.example:443" },
])("rejects ambiguous listener and publication roles for %o", (published) => {
  expect(requestTrust({ host: settings.listener.host, port: 0, dataFolder: ".", ...published }, 41321))
    .toMatchObject({ _tag: "ConflictingAuthority" })
})
