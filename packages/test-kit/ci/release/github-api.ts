import { createServer } from "node:http"
import { extensionArchive } from "../../../../.github/scripts/release/extension-archive.mts"
import { basename } from "node:path"
import { text } from "node:stream/consumers"
import { Effect } from "effect"
import { config } from "@easter-review-desk/browser-harness/config"
import { repositoryUrl } from "./history.ts"

const repository = new URL(repositoryUrl).pathname.slice(1)

// Answers the requests that the release sends and rejects any other one.
export const githubApi = Effect.acquireRelease(Effect.promise(async () => {
  const state = { refuseReleases: false, refuseUploads: false }
  const archives: string[] = []
  const published: string[] = []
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
        answer(accepted ? 201 : 422, { id: list.length, html_url: `${repositoryUrl}/releases`, upload_url: `http://${String(request.headers.host)}/upload{?name,label}` })
      })
    } else if (call === `POST /upload?name=${basename(extensionArchive)}` && !state.refuseUploads) {
      void text(request).then((archive) => {
        archives.push(archive)
        answer(201, { browser_download_url: `${repositoryUrl}/releases/download` })
      })
    } else if (call === `PATCH /repos/${repository}/releases/${String(releases.length)}`) {
      void text(request).then((change) => {
        published.push(change)
        answer(200, { html_url: `${repositoryUrl}/releases` })
      })
    } else answer(422, { message: "Refused" })
  })
  await new Promise<void>((resolve) => { server.listen(0, config.fixtures.host, resolve) })
  const address = server.address()
  if (address === null || typeof address === "string") throw new Error("Missing server port")
  return { server, state, archives, published, releases, refused, requests, url: `${config.fixtures.scheme}://${config.fixtures.host}:${String(address.port)}` }
}), ({ server }) => Effect.promise(() => new Promise<void>((resolve) => { server.close(() => { resolve() }) })))
