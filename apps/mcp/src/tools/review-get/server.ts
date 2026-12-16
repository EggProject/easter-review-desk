import { configureServer, type ServerRequest } from "../../config/server.ts"

export type ReadServer = (path: string, init?: RequestInit) => Promise<Response>

export function requestServer(
  path: string, init: RequestInit, source: readonly string[] | ServerRequest = process.argv.slice(2),
) {
  const request = typeof source === "function" ? source : configureServer(source, (address, init) =>
    fetch(new URL(path, address), { ...init, redirect: "error" }))
  return request(init)
}

export const readServer: ReadServer = async (path, init = { method: "GET" }) => {
  const response = await requestServer(path, init)
  if (!(response instanceof Response)) throw new Error(response.content[0].text)
  return response
}
