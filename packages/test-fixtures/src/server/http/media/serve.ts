import { HttpServer } from "effect/http"
import { announce } from "../../serve.ts"

export function serveMedia(fixture: { png: { key: string }, video: { key: string } }) {
  return HttpServer.addressFormattedWith(url => announce({ url, png: fixture.png.key, video: fixture.video.key }))
}
