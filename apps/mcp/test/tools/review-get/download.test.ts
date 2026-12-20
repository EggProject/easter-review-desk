import { mediaPrefix, mediaRoutes } from "@easter-review-desk-mcp/contract/http/media/group"
import { config } from "../../../src/config.ts"
import { readFile, rm, stat } from "node:fs/promises"
import { basename, dirname } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { withMarkPictures } from "../../../src/media/download/mark-pictures.ts"

it.live("downloads an encoded submission picture without decoding its local filename", () =>
  Effect.promise(() => {
    const src = mediaRoutes.read.replace(":key", encodeURIComponent("sub-a/1.png"))
    const bytes = Buffer.from([137, 80, 78, 71])
    return withMarkPictures((request) => {
      expect(request).toBe(src)
      return Promise.resolve(new Response(bytes))
    }, async (download) => {
      const { path } = await download(src)
      try {
        expect(basename(path)).toBe("sub-a%2F1" + config.pictureExtension)
        expect((await stat(path)).mode & 0o777).toBe(0o600)
        expect(await readFile(path)).toEqual(bytes)
      } finally {
        await rm(dirname(path), { recursive: true, force: true })
      }
    })
  }))

it.live("rejects encoded traversal, another slash, and non-picture keys before requesting them", () =>
  Effect.promise(async () => {
    for (const key of ["sub-a%2F..%2F1.png", "sub-a%252F1.png", "sub-a%2F1.txt", "sub-a%2F0.png"]) {
      const src = `${mediaPrefix}${key}`
      await expect(withMarkPictures(() => Promise.reject(new Error("Unexpected media request")), (download) => download(src)))
        .rejects.toThrow(`${src}: a kivágott kép nem olvasható. Érvénytelen médiaútvonal.`)
    }
  }))

it.live("reports an empty media response with the source path and reason", () =>
  Effect.promise(async () => {
    const src = mediaPrefix + "empty.png"
    await expect(withMarkPictures(() => Promise.resolve(new Response()), (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. A kép üres.`)
  }))

it.live("rejects an invalid media path before requesting it and explains the failure", () =>
  Effect.promise(async () => {
    const src = mediaPrefix + "../outside.png"
    const read = () => Promise.reject(new Error("Unexpected media request"))
    await expect(withMarkPictures(read, (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. Érvénytelen médiaútvonal.`)
  }))

it.live("reports a filesystem write failure with its code and without the temporary path", () =>
  Effect.promise(async () => {
    const src = `${mediaPrefix}${"x".repeat(256)}.png`
    await expect(withMarkPictures(() => Promise.resolve(new Response("media")), (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. Fájlrendszerhiba (ENAMETOOLONG).`)
  }))
