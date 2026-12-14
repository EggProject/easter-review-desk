import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { withMarkPictures } from "../../../src/media/download/mark-pictures.ts"

it.live("reports an empty media response with the source path and reason", () =>
  Effect.promise(async () => {
    const src = "/api/media/empty.png"
    await expect(withMarkPictures(() => Promise.resolve(new Response()), (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. A kép üres.`)
  }))

it.live("rejects an invalid media path before requesting it and explains the failure", () =>
  Effect.promise(async () => {
    const src = "/api/media/../outside.png"
    const read = () => Promise.reject(new Error("Unexpected media request"))
    await expect(withMarkPictures(read, (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. Érvénytelen médiaútvonal.`)
  }))

it.live("reports a filesystem write failure with its code and without the temporary path", () =>
  Effect.promise(async () => {
    const src = `/api/media/${"x".repeat(256)}.png`
    await expect(withMarkPictures(() => Promise.resolve(new Response("media")), (download) => download(src)))
      .rejects.toThrow(`${src}: a kivágott kép nem olvasható. Fájlrendszerhiba (ENAMETOOLONG).`)
  }))
