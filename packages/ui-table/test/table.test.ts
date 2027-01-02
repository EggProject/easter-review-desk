import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow } from "../src/table.ts"

const Message = UiSchema.TaggedEnum({ Selected: {} })
const Results = Html.component({
  name: "Results",
  props: Schema.Struct({ rows: Schema.Array(Schema.String) }),
  model: Schema.Struct({ selected: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ selected: false }),
  update: { Selected: $ => $.evolve({ selected: true }) },
  view: (h, model) => TableContainer(h).children(
    Table(h).attr("aria-label", "Decisions").children(
      TableHeader(h).children(TableRow(h).children(TableHead(h).children("Title"))),
      TableBody(h).children(...h.props.rows.map(title =>
        TableRow(h).attr("data-state", model.selected ? "selected" : "idle")
          .on("click", Message.Selected()).children(TableCell(h).children(title)))),
    ),
  ),
})

it.effect("presents a named table with a column heading even without data", () => Effect.gen(function*() {
  const scene = yield* HtmlScene.make(Results, { rows: [] })
  scene.expect(HtmlLocator.role("table", { name: "Decisions" })).toHaveCount(1)
    .expect(Locator.tag("th")).toHaveAttribute("scope", "col")
    .expect(Locator.tag("th")).toHaveText("Title")
    .expect(Locator.tag("td")).toHaveCount(0)
}))

it.effect("preserves row activation and the caller's cell content", () => Effect.gen(function*() {
  const scene = yield* HtmlScene.make(Results, { rows: ["Navigation"] })
  scene.expect(Locator.tag("td")).toHaveText("Navigation")
    .click(Locator.attr("data-state", "idle"))
    .expect(Locator.attr("data-state", "selected")).toHaveText("Navigation")
    .expect(Locator.tag("tr")).toHaveCount(2)
}))
