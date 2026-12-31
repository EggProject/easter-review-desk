import { form, textItem, upload } from "../reviews/intake/requests.ts"
import { serveQueries } from "../queries/serve.ts"

export const uploadCart = (request: Parameters<typeof upload>[0]) => upload(request, form({
  ...textItem, sessionId: "s-w27", issueKey: "kosár árfelirat javítása",
}), "cart item")

export function serveSubmissions(sample: unknown, handler: (request: Request) => Promise<Response>, idleTimeout: number) {
  return serveQueries(request => new URL(request.url).pathname === "/probe/cart"
    ? Response.json(sample)
    : handler(request), idleTimeout)
}
