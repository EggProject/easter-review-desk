import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"
import { errorText } from "@easter-review-desk/deployment-settings/deployment-settings"
import { readArchive, verifyArchive } from "@easter-review-desk/image-build/image-build"
import { writeArchive } from "../support/package-fixture.ts"

const archive = (images: { tag: string; platform: string }[]) => {
  const file = join(mkdtempSync(join(tmpdir(), "archive-")), "images.tar")
  writeArchive(file, images)
  return file
}
const failure = <A, E>(exit: Exit.Exit<A, E>) => {
  if (Exit.isSuccess(exit)) throw new Error("expected a failure")
  const reason = exit.cause.reasons.find((entry) => entry._tag === "Fail")
  return reason?._tag === "Fail" ? errorText(reason.error) : ""
}

describe("image archive", () => {
  it.effect("reads the tags and the platform of every image", () => Effect.gen(function* () {
    const file = archive([{ tag: "app:1", platform: "linux/arm64" }, { tag: "backup:1", platform: "linux/amd64" }])
    expect(yield* readArchive(file)).toEqual([
      { tags: ["app:1"], platform: "linux/arm64" }, { tags: ["backup:1"], platform: "linux/amd64" },
    ])
  }))

  it.effect("accepts the configured platform and rejects another one or a missing image", () => Effect.gen(function* () {
    const file = archive([{ tag: "app:1", platform: "linux/amd64" }, { tag: "backup:1", platform: "linux/arm64" }])
    expect(Exit.isSuccess(yield* Effect.exit(verifyArchive(file, ["app:1"], "linux/amd64")))).toBe(true)
    expect(failure(yield* Effect.exit(verifyArchive(file, ["app:1", "backup:1"], "linux/amd64"))))
      .toBe("a(z) backup:1 image platformja linux/arm64, a PLATFORM pedig linux/amd64: a NAS-on nem futna, ezért nem töltöm fel")
    expect(failure(yield* Effect.exit(verifyArchive(file, ["app:2"], "linux/amd64"))))
      .toBe("a(z) app:2 image nincs az image-csomagban; ellenőrizd a docker save kimenetét, majd futtasd újra a telepítőt")
    expect(failure(yield* Effect.exit(verifyArchive(join(tmpdir(), "missing-archive.tar"), ["app:1"], "linux/amd64"))))
      .toContain("az image-csomag nem olvasható")
  }))
})
