import type { ReadServer } from "../../tools/review-get/server.ts"

export function withMarkPictures<A>(
  read: ReadServer,
  use: (download: (src: string) => Promise<{ path: string; bytes: Buffer }>) => Promise<A>,
): Promise<A> {
  return use(async (src) => {
    const path = await read.files.download(src)
    const response = await read(src)
    if (!response.ok) throw new Error(`${src}: a kivágott kép nem olvasható. HTTP ${String(response.status)}.`)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (!bytes.length) throw new Error(`${src}: a kivágott kép nem olvasható. A kép üres.`)
    const length = response.headers.get("content-length")
    if (length !== null && bytes.length !== Number(length)) {
      throw new Error(`${src}: a kivágott kép nem olvasható. A kép hiányos.`)
    }
    return { path, bytes }
  })
}
