import { basename, dirname } from "node:path"
import { strictEqual } from "node:assert"
import { Effect, Layer } from "effect"
import { MediaFinalizer } from "@easter-review-desk/storage/media"

export const expectSiblings = (staged: string, destination: string) => {
  strictEqual(dirname(staged), dirname(destination))
  strictEqual(basename(staged).startsWith("."), true)
  strictEqual(basename(destination).startsWith("."), false)
}

export const checkedPublication = Layer.effect(MediaFinalizer, Effect.gen(function* () {
  const publisher = yield* MediaFinalizer
  return MediaFinalizer.of({
    finalize: (from, to) => {
      expectSiblings(from, to)
      return publisher.finalize(from, to)
    },
  })
})).pipe(Layer.provide(MediaFinalizer.layer))
