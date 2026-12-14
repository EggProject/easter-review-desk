import { configureServer } from "../../config/server.ts"

export type ReadServer = (path: string) => Promise<Response>

export const readServer: ReadServer = async (path) => {
  const request = configureServer(process.argv.slice(2), (address, init) =>
    fetch(new URL(path, address), { ...init, redirect: "error" }))
  const response = await request({ method: "GET" })
  if (!(response instanceof Response)) throw new Error(response.content[0].text)
  return response
}
