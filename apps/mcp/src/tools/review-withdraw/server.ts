import { configureServer } from "../../config/server.ts"

export type WithdrawServer = (path: string, init?: RequestInit) => Promise<Response>

export function withdrawServer(args: readonly string[] = process.argv.slice(2)): WithdrawServer {
  return async (path, init) => {
    const send = configureServer(args, (address, request) =>
      fetch(new URL(path, address), { ...request, redirect: "error" }))
    const response = await send(init ?? { method: "GET" })
    if (!(response instanceof Response)) throw new Error(response.content[0].text)
    return response
  }
}
