import { config as kit } from "@easter-review-desk/browser-harness/config"

const readNumber = (params: URLSearchParams, key: string): number | undefined => {
  const value = params.get(key)
  if (value === null || value.trim() === "") return undefined
  return Number(value)
}

export const readArea = (params: URLSearchParams) => {
  const left = readNumber(params, "left")
  const top = readNumber(params, "top")
  const width = readNumber(params, "width")
  const height = readNumber(params, "height")
  if (left === undefined || top === undefined || width === undefined || height === undefined) return undefined
  return { left, top, width, height }
}

export function serveImages(source: Uint8Array, cropResponse: (request: Request) => Promise<Response>) {
  return Bun.serve({
    hostname: kit.fixtures.host,
    port: kit.fixtures.port,
    fetch(request) {
      const path = new URL(request.url).pathname
      if (path === "/source.png") return new Response(new Uint8Array(source), { headers: { "content-type": "image/png" } })
      if (path === "/crop") return cropResponse(request)
      return new Response("Not found", { status: 404 })
    },
  })
}
