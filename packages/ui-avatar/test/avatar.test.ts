import { describe, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing"
import { Locator } from "effect/ui/testing"
import {
  Avatar,
  AvatarBadge,
  AvatarGroup,
  AvatarGroupCount
} from "../src/avatar.ts"

const AvatarHarness = Html.component({
  name: "AvatarHarness",
  props: Schema.Struct({
    size: Schema.optional(Schema.Literals(["default", "sm", "lg"])),
    src: Schema.optional(Schema.String),
    initials: Schema.String
  }),
  model: Schema.Struct({ pressed: Schema.Boolean }),
  message: Schema.Literal("Pressed")
}).make({
  init: () => ({ pressed: false }),
  update: ($) => $.evolve({ pressed: true }),
  view: (h, model) =>
    h.div(
      Avatar(h, {
        key: "profile",
        size: h.props.size,
        class: "profile",
        props: h.props.src === undefined ? {} : { src: h.props.src },
        view: (avatar) =>
          avatar.root(h.span).children(
            avatar.image(h.img.attr("alt", "Ada Lovelace")),
            avatar.fallback(h.span)?.children(
              h.button.on("click", "Pressed").children(h.props.initials)
            ),
            AvatarBadge(h).children("online")
          )
      }),
      h.span.attr("role", "status").children(
        model.pressed ? "Pressed" : "Waiting"
      )
    )
})

const root = Locator.attr("data-slot", "avatar")
const image = Locator.attr("data-slot", "avatar-image")
const fallback = Locator.attr("data-slot", "avatar-fallback")
const badge = Locator.attr("data-slot", "avatar-badge")

const GroupHarness = Html.component({
  name: "AvatarGroupHarness",
  props: Schema.Struct({}),
  model: Schema.Null,
  message: Schema.Never
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    AvatarGroup(h).children(
      Avatar(h, {
        key: "first",
        view: (avatar) =>
          avatar.root(h.span).children(
            avatar.fallback(h.span)?.children("AL")
          )
      }),
      Avatar(h, {
        key: "second",
        view: (avatar) =>
          avatar.root(h.span).children(
            avatar.fallback(h.span)?.children("GH")
          )
      }),
      AvatarGroupCount(h).children("+3")
    )
})

describe("Avatar", () => {
  for (const size of ["default", "sm", "lg"] as const) {
    it.effect("keeps the " + size + " size and fallback content", () =>
      Effect.gen(function*() {
        const scene = yield* HtmlScene.make(AvatarHarness, {
          size,
          initials: "AL"
        })

        scene
          .expect(root).toHaveAttributes({
            class: "review-desk-avatar profile",
            "data-size": size
          })
          .expect(image).toBeAbsent()
          .expect(fallback).toHaveAttributes({
            class: "review-desk-avatar-fallback"
          })
          .expect(fallback).toHaveText("AL")
          .expect(badge).toHaveAttributes({
            class: "review-desk-avatar-badge"
          })
          .expect(badge).toHaveText("online")
          .click(HtmlLocator.role("button", { name: "AL" }))
          .expect(Locator.attr("role", "status")).toHaveText("Pressed")
      }))
  }

  it.effect("shows the fallback while the picture loads", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(AvatarHarness, {
        src: "/ada.png",
        initials: "AL"
      })

      scene
        .expect(root).toHaveAttribute("data-size", "default")
        .expect(image).toBeAbsent()
        .expect(fallback).toHaveText("AL")
    }))

  it.effect("groups avatars with a count", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(GroupHarness, {})

      scene
        .expect(Locator.attr("data-slot", "avatar-group")).toHaveAttribute(
          "class",
          "review-desk-avatar-group"
        )
        .expect(Locator.className("review-desk-avatar-group")).toHaveCount(1)
        .expect(Locator.attr("data-slot", "avatar")).toHaveCount(2)
        .expect(root).toHaveCount(2)
        .expect(Locator.attr("data-slot", "avatar-group-count"))
        .toHaveAttributes({
          class: "review-desk-avatar-group-count"
        })
        .expect(Locator.attr("data-slot", "avatar-group-count")).toHaveText("+3")
    }))
})
