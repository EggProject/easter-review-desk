import { eventsRoutes } from "@easter-review-desk-mcp/contract/http/events/group"
import { submissionsRoutes } from "@easter-review-desk-mcp/contract/http/submissions/group"
import { expect, it } from "@effect/vitest"
import { deskOrigin } from "@/capture/origin.ts"
import { saveServerAddress } from "@/config/server-address.ts"
import { deskEndpoint } from "@/live/submit/desk-url.ts"
import { fakeStorage } from "../../support/fake-storage.ts"

it("builds an endpoint on the saved origin and ignores a path, query or fragment", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "https://desk.example:8443/desk?view=review#mark")
  expect(await deskOrigin(storage)).toBe("https://desk.example:8443")
  expect(await deskEndpoint(storage, `${submissionsRoutes.submit}/`)).toBe("https://desk.example:8443/api/submissions/")
  expect(await deskEndpoint(storage, eventsRoutes.stream)).toBe("https://desk.example:8443/api/events")
})

it("returns no origin when the saved address is absent or not an http address", async () => {
  const empty = fakeStorage()
  expect(await deskOrigin(empty)).toBeUndefined()
  expect(await deskEndpoint(empty, `${submissionsRoutes.submit}/`)).toBeUndefined()
  for (const address of ["", "/relative/path", "data:text/html,desk", "file:///desk"]) {
    const storage = fakeStorage()
    await saveServerAddress(storage, address)
    expect(await deskOrigin(storage), address).toBeUndefined()
  }
})

it("returns no origin when storage cannot be read", async () => {
  const storage = { get: () => Promise.reject(new Error("Cannot read setting")) }
  expect(await deskOrigin(storage)).toBeUndefined()
})
