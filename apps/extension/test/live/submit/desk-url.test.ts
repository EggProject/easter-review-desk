import { keyConnection } from "@/config/key.ts"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { expect, it } from "@effect/vitest"
import { deskOrigin } from "@easter-review-desk/page-capture/origin"
import { saveServerAddress } from "@easter-review-desk/extension-sign-in/address-storage"
import { deskEndpoint } from "@easter-review-desk/extension-sign-in/desk-url"
import { fakeStorage } from "../../support/fake-storage.ts"

it("builds an endpoint on the saved origin and ignores a path, query or fragment", async () => {
  const storage = fakeStorage()
  await saveServerAddress(storage, "https://desk.example:8443/desk?view=review#mark")
  expect(await deskOrigin(storage)).toBe("https://desk.example:8443")
  expect(await deskEndpoint(keyConnection(storage), `${submissionsRoutes.submit}/`)).toEqual({
    url: "https://desk.example:8443/api/submissions/", headers: {},
  })
  expect(await deskEndpoint(keyConnection(storage), eventsRoutes.stream)).toEqual({
    url: "https://desk.example:8443/api/events", headers: {},
  })
})

it("returns no origin when the saved address is absent or not an http address", async () => {
  const empty = fakeStorage()
  expect(await deskOrigin(empty)).toBeUndefined()
  expect(await deskEndpoint(keyConnection(empty), `${submissionsRoutes.submit}/`)).toEqual({
    failure: { _tag: "MissingDeskAddress" },
  })
  for (const address of ["", "/relative/path", "data:text/html,desk", "file:///desk"]) {
    const storage = fakeStorage()
    await saveServerAddress(storage, address)
    expect(await deskOrigin(storage), address).toBeUndefined()
    expect(await deskEndpoint(keyConnection(storage), eventsRoutes.stream)).toEqual({
      failure: { _tag: address ? "InvalidDeskAddress" : "MissingDeskAddress" },
    })
  }
})

it("returns no origin when storage cannot be read", async () => {
  const storage = { get: () => Promise.reject(new Error("Cannot read setting")) }
  expect(await deskOrigin(storage)).toBeUndefined()
  expect(await deskEndpoint(keyConnection(storage), eventsRoutes.stream)).toEqual({
    failure: { _tag: "UnreadableSettings" },
  })
})
