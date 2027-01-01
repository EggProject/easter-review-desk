import { it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import { ErrorState } from "../src/error-state.ts"

const Failure = Html.component({
  name: "FailedSession",
  props: Schema.Struct({ retry: Schema.Boolean }),
  model: Schema.Boolean,
  message: Schema.Literal("Retry"),
}).make({
  init: () => false,
  update: () => true,
  view: (h, pending) => pending
    ? h.p.attr("role", "status").children("Connecting")
    : ErrorState(h, {
      title: "Offline",
      description: "Check the connection",
      action: h.props.retry && h.button.on("click", "Retry").children("Retry"),
    }),
})

it.effect("announces the title and leaves the description as ordinary card text", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Failure, { retry: false })
    scene
      .expect(HtmlLocator.role("alert")).toHaveText("Offline")
      .expect(Locator.attr("data-slot", "card-description")).toHaveText("Check the connection")
      .expect(Locator.attr("data-slot", "card-content")).toHaveCount(0)
  }))

it.effect("sends a retry to the parent through the optional action", () =>
  Effect.gen(function* () {
    const scene = yield* HtmlScene.make(Failure, { retry: true })
    scene
      .click(HtmlLocator.role("button", { name: "Retry" }))
      .expect(HtmlLocator.role("status")).toHaveText("Connecting")
      .expect(HtmlLocator.role("alert")).toHaveCount(0)
  }))
