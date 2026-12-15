import { configureServer } from "../../config/server.ts"

export type ReviewChangeRequest = (path: string, init: RequestInit & { method: "GET" | "POST" }) => Promise<Response>

export function reviewChangeRequest(args: readonly string[] = process.argv.slice(2)): ReviewChangeRequest {
  return async (path, init) => {
    const send = configureServer(args, (address, request) =>
      fetch(new URL(path, address), { ...request, redirect: "error" }))
    const response = await send(init)
    if (!(response instanceof Response)) throw new Error(response.content[0].text)
    return response
  }
}
