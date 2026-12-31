import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { execFileSync } from "node:child_process"
import { symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { workspaceRoot } from "../src/planner-tests.ts"

it.effect("type-checks an Effect UI component and its browser mount with exact optional props", () =>
  Effect.gen(function* () {
    const folder = yield* tempFolder
    symlinkSync(join(workspaceRoot, "node_modules"), join(folder, "node_modules"), "dir")
    writeFileSync(join(folder, "review.ts"), `
import { Schema } from "effect"
import { Html, BrowserHost } from "effect/ui/html"
import { UiSchema } from "effect/ui"

const Message = UiSchema.TaggedEnum({ ClickedReview: {} })
const Review = Html.component({
  name: "Review",
  props: Schema.Struct({ title: Schema.String }),
  model: Schema.Struct({ opened: Schema.Boolean }),
  message: Message
}).make({
  init: () => ({ opened: false }),
  update: { ClickedReview: $ => $.evolve({ opened: true }) },
  view: (h, model) => h.button.disabled(model.opened).on("click", Message.ClickedReview()).children("Review")
})
export const mount = (root: HTMLElement) => BrowserHost.mount(Review, { title: "Test" }, root)
`)
    const output = execFileSync(join(workspaceRoot, "node_modules/.bin/tsc"), [
      "--ignoreConfig", "--noEmit", "--strict", "--exactOptionalPropertyTypes", "--noUncheckedIndexedAccess",
      "--module", "preserve", "--target", "es2023", "--skipLibCheck", "--types", "bun", "review.ts",
    ], { cwd: folder, encoding: "utf8" })
    expect(output).toBe("")
  }))
