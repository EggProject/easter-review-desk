import type { ServerRequest } from "../../config/server.ts"

export type ReadServer = ((path: string, init?: RequestInit) => Promise<Response>) & Pick<ServerRequest, "files">

export function readServer(path: string, init: RequestInit, request: ServerRequest): ReturnType<ServerRequest> {
  return request(init, path)
}

export function serverReader(request: ServerRequest): ReadServer {
  return Object.assign(async (path: string, init: RequestInit = { method: "GET" }) => {
    const response = await readServer(path, init, request)
    if (!(response instanceof Response)) throw new Error(response.content[0].text)
    return response
  }, { files: request.files })
}
