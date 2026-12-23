import { createServer } from "node:http"
import { text } from "node:stream/consumers"
import { Effect } from "effect"
import { config } from "../../src/config.ts"
import { repositoryUrl } from "./history.ts"

const repository = new URL(repositoryUrl).pathname.slice(1)

// Answers the two requests that the release sends and rejects any other one.
export const githubApi = Effect.acquireRelease(Effect.promise(async () => {
  const state = { refuseReleases: false }
  const releases: string[] = []
  const refused: string[] = []
  const requests: string[] = []
  const server = createServer((request, response) => {
    const call = `${String(request.method)} ${String(request.url)}`
    requests.push(call)
    const answer = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body))
    if (call === `GET /repos/${repository}`) {
      answer(200, { full_name: repository, clone_url: `${repositoryUrl}.git` })
    } else if (call === `POST /repos/${repository}/releases`) {
      void text(request).then((release) => {
        const accepted = !state.refuseReleases
        const list = accepted ? releases : refused
        list.push(release)
        answer(accepted ? 201 : 422, { id: list.length, html_url: `${repositoryUrl}/releases` })
      })
    } else answer(422, { message: "Refused" })
  })
  await new Promise<void>((resolve) => { server.listen(0, config.fixtures.host, resolve) })
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("Missing server port")
  return { server, state, releases, refused, requests, url: `${config.fixtures.scheme}://${config.fixtures.host}:${String(address.port)}` }
}), ({ server }) => Effect.promise(() => new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
