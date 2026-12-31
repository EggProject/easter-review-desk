import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { goldenFolder, keepGoldens } from "../../../../scripts/browser/keep-goldens.ts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

const write = (root: string, path: string, content: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), content)
}

it.effect("copies updated goldens back after a failing run and reports every file and the exit code", () => Effect.gen(function* () {
  const source = yield* tempFolder
  const target = yield* tempFolder
  const folder = join(goldenFolder, "chrome-driver")
  expect(goldenFolder).toBe("packages/test-kit/goldens/")
  write(source, join(folder, "same.png"), "same")
  write(source, join(folder, "changed.png"), "new")
  write(source, join(folder, "nested/added.png"), "added")
  write(source, join(goldenFolder, "inbox/other.png"), "other")
  write(target, join(folder, "same.png"), "same")
  write(target, join(folder, "changed.png"), "old")
  write(target, join(folder, "kept.png"), "kept")
  write(target, join(goldenFolder, "inbox/other.png"), "untouched")

  expect(keepGoldens(source, target, ["chrome-driver", "app-shell"], 1)).toEqual([
    `updated ${join(folder, "changed.png")}`,
    `added ${join(folder, "nested/added.png")}`,
    `unchanged ${join(folder, "same.png")}`,
    `no goldens ${join(goldenFolder, "app-shell")}`,
    "snapshot update exited with code 1",
  ])
  const read = (path: string) => readFileSync(join(target, path), "utf8")
  expect(read(join(folder, "changed.png"))).toBe("new")
  expect(read(join(folder, "nested/added.png"))).toBe("added")
  expect(read(join(folder, "same.png"))).toBe("same")
  expect(read(join(folder, "kept.png"))).toBe("kept")
  expect(read(join(goldenFolder, "inbox/other.png"))).toBe("untouched")
  expect(keepGoldens(source, target, [], 0)).toEqual(["snapshot update exited with code 0"])
}))
