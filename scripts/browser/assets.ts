export function assetUrl(name: string, path: string): string {
  const origin = process.env.REVIEW_DESK_ASSETS
  if (!origin) throw new Error("Missing browser static server")
  return origin + "/" + name + "/" + (path === "/" ? "index.html" : path.replace(/^\//, ""))
}

export async function staticResponse(name: string, path: string, htmlOrigin?: string) {
  const response = await fetch(assetUrl(name, path))
  if (!htmlOrigin) return response
  const html = await response.text()
  return new Response(html.replace("<html", `<html data-html-origin="${new URL(htmlOrigin).origin}"`), {
    status: response.status, headers: { "content-type": "text/html; charset=utf-8" },
  })
}

// Keep the test's API, cookies and SSE stream on its isolated origin.
export function staticRoutes(name: string, htmlOrigin?: string) {
  if (!process.env.REVIEW_DESK_ASSETS) throw new Error("Missing browser static server")
  return {
    "/": { GET: () => staticResponse(name, "/", htmlOrigin) },
    "/assets/*": { GET: (request: Request) => staticResponse(name, new URL(request.url).pathname) },
  }
}
