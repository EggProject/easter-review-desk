import { configureServer, type ServerRequest } from "../../config/server.ts"

export type ReadServer = (path: string, init?: RequestInit) => Promise<Response>

export function readServer(path: string, init?: RequestInit): Promise<Response>
export function readServer(path: string, init: RequestInit, request: ServerRequest): ReturnType<ServerRequest>
export async function readServer(path: string, init: RequestInit = { method: "GET" }, request?: ServerRequest) {
  const response = await (request ?? configureServer(process.argv.slice(2)))(init, path)
  if (request) return response
  if (!(response instanceof Response)) throw new Error(response.content[0].text)
  return response
}
