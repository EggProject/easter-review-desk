import { expect, it, vi } from "vitest"
import { addressKey } from "@easter-review-desk/extension-sign-in/address-storage"
import { deskEndpoint } from "@easter-review-desk/extension-sign-in/desk-url"
import { createDeskConnection, type DeskAccess } from "@easter-review-desk/extension-sign-in/extension-sign-in"

const origin = "https://desk.example:8443"

function connect(access: DeskAccess) {
  const get = vi.fn(() => Promise.resolve({ [addressKey]: origin + "/desk" }))
  const read = vi.fn(() => Promise.resolve(access))
  const connection = createDeskConnection({ get }, { protocols: ["https:"], reconnectMs: 200 }, {
    read,
    observe: () => vi.fn(),
  })
  return { connection, read }
}

it("reads the signed-in account on the configured origin and keeps requests on that origin", async () => {
  const access = { origin, accountId: "first", headers: { authorization: "Bearer example" } }
  const { connection, read } = connect(access)
  expect(await connection.current()).toEqual(access)
  expect(read).toHaveBeenCalledExactlyOnceWith(origin, undefined)
  expect(await deskEndpoint(connection, "/api/events")).toEqual({ url: origin + "/api/events", headers: access.headers })
  expect(await deskEndpoint(connection, "//other.example/api/events")).toEqual({
    failure: { _tag: "InvalidDeskAddress" },
  })
})

it("does not forward credentials for another Desk or an empty account", async () => {
  for (const account of [{ origin: "https://other.example", accountId: "second" }, { origin, accountId: " " }]) {
    const { connection } = connect({ ...account, headers: { authorization: "Bearer example" } })
    expect(await connection.current()).toEqual({ failure: { _tag: "ConnectionChanged" } })
  }
})
