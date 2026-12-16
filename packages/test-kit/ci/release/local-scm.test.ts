import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { Errors } from "release-please"
import { tempFolder } from "../../src/effect/temp-folder.ts"
import { releaseHistory } from "./history.ts"
import { localScm } from "./local-scm.ts"

it.effect("matches Git tag names and distinguishes a missing file from an unknown branch", () =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const { git } = releaseHistory(folder, "1.0.0", ["fix: preserve review marks"], false)
    git(["branch", "v1.0.0", "main"])
    const sha = git(["rev-parse", "refs/tags/v1.0.0"]).trim()

    yield* Effect.promise(async () => {
      const github = await localScm(folder)
      expect(await github.tagIterator().next()).toEqual({ done: false, value: { name: "v1.0.0", sha } })
      expect(await github.releaseIterator().next()).toMatchObject({ done: false, value: { tagName: "v1.0.0", sha } })
      await expect(github.getFileContentsOnBranch("absent.json", "main")).rejects.toBeInstanceOf(Errors.FileNotFoundError)
      await expect(github.getFileContentsOnBranch("package.json", "unknown")).rejects.toMatchObject({ code: 128 })
    })
  })))
