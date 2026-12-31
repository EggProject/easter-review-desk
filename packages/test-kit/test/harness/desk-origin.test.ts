import { createServer, request } from "node:http"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { startDeskOrigin } from "../../browser/arrival-notification/desk-origin.ts"
import { config, fixtureAddress } from "@easter-review-desk/browser-harness/config"

const { host } = config.fixtures

const recorder = Effect.acquireRelease(
  Effect.promise(async () => {
    const targets: Array<string | undefined> = []
    const server = createServer((incoming, outgoing) => {
      targets.push(incoming.url)
      outgoing.end("recorded")
    })
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject)
      server.listen(config.fixtures.port, host, resolve)
    })
    const address = server.address()
    if (address === null || typeof address === "string") throw new Error("the recorder has no port")
    return { server, targets, port: address.port }
  }),
  ({ server }) => Effect.promise(() => new Promise<void>((resolve) => {
    server.closeAllConnections()
    server.close(() => {
      resolve()
    })
  })),
)

const setup = Effect.gen(function* () {
  const service = yield* recorder
  const other = yield* recorder
  const desk = yield* Effect.acquireRelease(
    Effect.promise(() => startDeskOrigin("", `${fixtureAddress}:${String(service.port)}`)),
    (origin) => Effect.promise(() => origin.close()),
  )
  return { service, other, desk }
})

// fetch normalizes its address, and only a raw request target reaches the server as written
const send = (port: number, path: string) => Effect.promise(() => new Promise<number | undefined>((resolve, reject) => {
  request({ host, port, path }, (answer) => {
    answer.resume()
    answer.once("end", () => {
      resolve(answer.statusCode)
    })
  }).once("error", reject).end()
}))

it.effect("forwards an API request to the service with its target unchanged", () => Effect.gen(function* () {
  const { service, other, desk } = yield* setup
  const status = yield* send(desk.port, "/api/reviews/?page=2")
  expect({ status, service: service.targets, other: other.targets })
    .toEqual({ status: 200, service: ["/api/reviews/?page=2"], other: [] })
}))

it.effect.each(["//", "/\\", "http://"])("answers 404 to a request target that names another host after %s", (prefix) =>
  Effect.gen(function* () {
    const { service, other, desk } = yield* setup
    const status = yield* send(desk.port, `${prefix}${host}:${String(other.port)}/api/reviews/`)
    expect({ status, service: service.targets, other: other.targets })
      .toEqual({ status: 404, service: [], other: [] })
  }))
