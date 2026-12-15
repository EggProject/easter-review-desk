import { configureServer } from "../../config/server.ts"

export type AnnotateServer = (path: string, init?: RequestInit) => Promise<Response>

export function annotateServer(args: readonly string[] = process.argv.slice(2)): AnnotateServer {
  return async (path, init) => {
    const send = configureServer(args, (address, request) =>
      fetch(new URL(path, address), { ...request, redirect: "error" }))
    const response = await send(init ?? { method: "GET" })
    if (!(response instanceof Response)) throw new Error(response.content[0].text)
    return response
  }
}
