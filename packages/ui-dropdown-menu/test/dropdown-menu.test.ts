import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import type { MenuEvents, MenuItem } from "effect/ui/kit"
import {
  DropdownMenu,
  DropdownMenuShortcut
} from "../src/dropdown-menu.ts"

const words = {
  hu: {
    trigger: "Menü megnyitása",
    actions: "Műveletek",
    archive: "Archiválás",
    shortcut: "⌘A",
    remove: "Törlés",
    wrap: "Sortörés",
    normal: "Normál",
    fast: "Gyors",
    share: "Megosztás",
    email: "E-mail",
    link: "Hivatkozás"
  },
  en: {
    trigger: "Open menu",
    actions: "Actions",
    archive: "Archive",
    shortcut: "⌘A",
    remove: "Delete",
    wrap: "Wrap lines",
    normal: "Normal",
    fast: "Fast",
    share: "Share",
    email: "Email",
    link: "Link"
  }
} as const

const DemoMenuProps = Schema.Struct({
  language: Schema.Literals(["hu", "en"])
})

const DemoMenuModel = Schema.Struct({
  rootOpen: Schema.Boolean,
  subOpen: Schema.Boolean,
  wrap: Schema.Boolean,
  speed: Schema.Literals(["normal", "fast"]),
  lastAction: Schema.String
})

const DemoMenuMessage = UiSchema.TaggedEnum({
  RootRequestedOpen: {},
  RootRequestedClose: {},
  RootPicked: {
    value: Schema.String,
    checked: Schema.optional(Schema.Boolean)
  },
  SubRequestedOpen: {},
  SubRequestedClose: {},
  SubPicked: { value: Schema.String }
})

const rootOnEmit = (event: MenuEvents) => {
  switch (event._tag) {
    case "RequestedOpen":
      return DemoMenuMessage.RootRequestedOpen()
    case "RequestedClose":
      return DemoMenuMessage.RootRequestedClose()
    case "Picked":
      return event.checked === undefined
        ? DemoMenuMessage.RootPicked({ value: event.value })
        : DemoMenuMessage.RootPicked({
          value: event.value,
          checked: event.checked
        })
    default:
      return undefined
  }
}

const subOnEmit = (event: MenuEvents) => {
  switch (event._tag) {
    case "RequestedOpen":
      return DemoMenuMessage.SubRequestedOpen()
    case "RequestedClose":
      return DemoMenuMessage.SubRequestedClose()
    case "Picked":
      return DemoMenuMessage.SubPicked({ value: event.value })
    default:
      return undefined
  }
}

const DemoMenu = Html.component({
  name: "DemoMenu",
  props: DemoMenuProps,
  model: DemoMenuModel,
  message: DemoMenuMessage
}).make({
  init: () => ({
    rootOpen: false,
    subOpen: false,
    wrap: false,
    speed: "normal",
    lastAction: "none"
  }),
  update: {
    RootRequestedOpen: ($) => $.evolve({ rootOpen: true }),
    RootRequestedClose: ($) =>
      $.evolve({ rootOpen: false, subOpen: false }),
    RootPicked: ($, { value, checked }) => {
      if (value === "wrap") {
        const wrap = checked ?? !$.model.wrap
        return $.evolve({
          wrap,
          lastAction: `wrap:${wrap ? "on" : "off"}`
        })
      }
      if (value === "normal" || value === "fast") {
        return $.evolve({
          speed: value,
          lastAction: `speed:${value}`
        })
      }
      return $.evolve({ lastAction: `item:${value}` })
    },
    SubRequestedOpen: ($) => $.evolve({ subOpen: true }),
    SubRequestedClose: ($) => $.evolve({ subOpen: false }),
    SubPicked: ($, { value }) =>
      $.evolve({ lastAction: `sub:${value}` })
  },
  view: (h, model) => {
    const labels = words[h.props.language]
    const rootItems: ReadonlyArray<MenuItem> = [
      { value: "archive", label: labels.archive },
      { value: "delete", label: labels.remove, disabled: true },
      { value: "wrap", label: labels.wrap, checked: model.wrap },
      {
        value: "normal",
        label: labels.normal,
        checked: model.speed === "normal"
      },
      {
        value: "fast",
        label: labels.fast,
        checked: model.speed === "fast"
      },
      { value: "share", label: labels.share }
    ]
    const subItems: ReadonlyArray<MenuItem> = [
      { value: "email", label: labels.email },
      { value: "link", label: labels.link }
    ]
    return h.div.class("demo-menu").children(
      h.p.attr("role", "status").children(model.lastAction),
      DropdownMenu(h, {
        key: "root",
        props: { open: model.rootOpen, items: rootItems },
        onEmit: rootOnEmit,
        view: (dropdownMenu) =>
          h.div.class("demo-menu-root").children(
            dropdownMenu.trigger({ element: h.button }).children(
              labels.trigger
            ),
            dropdownMenu.portal(h.div).children(
              dropdownMenu.content(h.div).children(
                dropdownMenu.group({ element: h.div, group: "actions" }).children(
                  dropdownMenu.label({ element: h.div, group: "actions" }).children(
                    labels.actions
                  ),
                  dropdownMenu.item({ element: h.div, value: "archive" }).children(
                    labels.archive,
                    DropdownMenuShortcut(h).children(labels.shortcut)
                  ),
                  dropdownMenu.item({
                    element: h.div,
                    value: "delete",
                    inset: true,
                    variant: "destructive"
                  }).children(labels.remove),
                  dropdownMenu.checkboxItem({
                    element: h.div,
                    value: "wrap"
                  }).children(labels.wrap),
                  dropdownMenu.radioGroup(h.div).children(
                    dropdownMenu.radioItem({
                      element: h.div,
                      value: "normal"
                    }).children(labels.normal),
                    dropdownMenu.radioItem({
                      element: h.div,
                      value: "fast",
                      inset: true
                    }).children(labels.fast)
                  )
                ),
                dropdownMenu.separator(h.div),
                DropdownMenu(h, {
                  key: "share",
                  props: {
                    open: model.subOpen,
                    items: subItems,
                    parentItem: "share"
                  },
                  onEmit: subOnEmit,
                  view: (shareMenu) =>
                    h.div.class("demo-menu-submenu").children(
                      dropdownMenu.item({
                        element: shareMenu.submenuTrigger(h.div),
                        value: "share"
                      }).children(labels.share),
                      shareMenu.portal(h.div).children(
                        shareMenu.subContent(h.div).children(
                          shareMenu.item({
                            element: h.div,
                            value: "email"
                          }).children(labels.email),
                          shareMenu.item({
                            element: h.div,
                            value: "link"
                          }).children(labels.link)
                        )
                      )
                    )
                })
              )
            )
          )
      })
    )
  }
})

interface TrackMenuPositionOptions {
  readonly side: unknown
  readonly align: unknown
  readonly sideOffset: unknown
  readonly alignOffset: unknown
}

const trackMenuOptions = (
  args: unknown
): TrackMenuPositionOptions | undefined => {
  if (typeof args !== "object" || args === null || !("position" in args)) {
    return undefined
  }
  const position = args.position
  if (
    typeof position !== "object" || position === null ||
    !("options" in position)
  ) {
    return undefined
  }
  const options = position.options
  if (typeof options !== "object" || options === null) return undefined
  return {
    side: "side" in options ? options.side : undefined,
    align: "align" in options ? options.align : undefined,
    sideOffset: "sideOffset" in options ? options.sideOffset : undefined,
    alignOffset: "alignOffset" in options ? options.alignOffset : undefined
  }
}

interface RecordedTestHost {
  readonly host: {
    readonly mounts: () => ReadonlyArray<{
      readonly mount: { readonly name: string; readonly args: unknown }
    }>
  }
}

const trackMenuOptionsOf = (
  testHost: RecordedTestHost
): ReadonlyArray<TrackMenuPositionOptions> => {
  const collected: Array<TrackMenuPositionOptions> = []
  for (const entry of testHost.host.mounts()) {
    if (entry.mount.name !== "TrackMenu") continue
    const options = trackMenuOptions(entry.mount.args)
    if (options !== undefined) collected.push(options)
  }
  return collected
}

const PositionedMenuMessage = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {}
})

const PositionedMenu = Html.component({
  name: "PositionedMenu",
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PositionedMenuMessage
}).make({
  init: () => ({ open: false }),
  update: {
    RequestedOpen: ($) => $.evolve({ open: true }),
    RequestedClose: ($) => $.evolve({ open: false })
  },
  view: (h, model) =>
    DropdownMenu(h, {
      key: "positioned-menu",
      props: {
        open: model.open,
        items: [{ value: "one", label: "One" }],
        align: "end",
        alignOffset: 7,
        side: "top",
        sideOffset: 12
      },
      onEmit: (event) => {
        switch (event._tag) {
          case "RequestedOpen":
            return PositionedMenuMessage.RequestedOpen()
          case "RequestedClose":
            return PositionedMenuMessage.RequestedClose()
          default:
            return undefined
        }
      },
      view: (menu) =>
        h.div(
          menu.trigger({ element: h.button }).children("Open positioned menu"),
          menu.portal(h.div).children(
            menu.content(h.div).children(
              menu.item({ element: h.div, value: "one" }).children("One")
            )
          )
        )
    })
})

const Showcase = Html.component({
  name: "DropdownMenuShowcase",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    h.div(
      DropdownMenuShortcut(h).children("⌘K"),
      DropdownMenu(h, {
        props: {
          open: false,
          items: [{ value: "one", label: "One" }]
        },
        onEmit: () => undefined,
        view: (dropdownMenu) =>
          h.div(
            dropdownMenu.trigger({ element: h.button }).children("Open"),
            dropdownMenu.portal(h.div).children(
              dropdownMenu.content(h.div).children(
                dropdownMenu.item({ element: h.div, value: "one" }).children(
                  "One"
                )
              )
            )
          )
      })
    )
})

describe("DropdownMenu", () => {
  it.effect("renders its static trigger and shortcut parts in a scene", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Showcase, {})
      const trigger = HtmlLocator.role("button", { name: "Open" })
      const portal = Locator.attr("data-slot", "dropdown-menu-portal")
      const content = Locator.attr("data-slot", "dropdown-menu-content")
      const shortcut = Locator.attr("data-slot", "dropdown-menu-shortcut")

      scene
        .expect(trigger).toHaveAttributes({
          type: "button",
          "aria-haspopup": "menu",
          "aria-expanded": "false",
          "data-slot": "dropdown-menu-trigger"
        })
        .expect(portal).toHaveAttributes({
          class: "review-desk-dropdown-menu-portal",
          "data-slot": "dropdown-menu-portal"
        })
        .expect(content).toHaveAttributes({
          class: "review-desk-dropdown-menu-content",
          "data-slot": "dropdown-menu-content",
          "data-align": "start",
          "data-side": "bottom"
        })
        .expect(shortcut).toHaveAttributes({
          class: "review-desk-dropdown-menu-shortcut",
          "data-slot": "dropdown-menu-shortcut"
        })
        .expect(shortcut).toHaveText("⌘K")
    }))

  it.effect("opens every part, selects with the keyboard and closes on Escape", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DemoMenu, { language: "hu" })
      const labels = words.hu
      const trigger = HtmlLocator.role("button", { name: labels.trigger })
      const content = Locator.attr("data-slot", "dropdown-menu-content")
      const group = Locator.attr("data-slot", "dropdown-menu-group")
      const label = Locator.attr("data-slot", "dropdown-menu-label")
      const archive = Locator.attr("data-menu-item", "archive")
      const remove = Locator.attr("data-menu-item", "delete")
      const shortcut = Locator.attr("data-slot", "dropdown-menu-shortcut")
      const separator = Locator.attr("data-slot", "dropdown-menu-separator")
      const checkbox = HtmlLocator.role("menuitemcheckbox", {
        name: labels.wrap
      })
      const checkboxIndicator = Locator.attr(
        "data-slot",
        "dropdown-menu-checkbox-item-indicator"
      )
      const radioGroup = Locator.attr("data-slot", "dropdown-menu-radio-group")
      const radioNormal = HtmlLocator.role("menuitemradio", {
        name: labels.normal
      })
      const radioFast = HtmlLocator.role("menuitemradio", {
        name: labels.fast
      })

      yield* play.expect(trigger).toHaveAttributes({
        type: "button",
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        "data-slot": "dropdown-menu-trigger"
      })
      yield* play.expect(HtmlLocator.role("status")).toHaveText("none")

      yield* play.click(trigger)

      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(content).toHaveAttributes({
        class: "review-desk-dropdown-menu-content",
        "data-slot": "dropdown-menu-content"
      })
      yield* play.expect(content).toHaveAttribute("data-open")
      yield* play.expect(group).toHaveAttributes({
        class: "review-desk-dropdown-menu-group",
        "data-slot": "dropdown-menu-group"
      })
      yield* play.expect(label).toHaveAttributes({
        class: "review-desk-dropdown-menu-label",
        "data-slot": "dropdown-menu-label"
      })
      yield* play.expect(archive).toHaveAttributes({
        class: "review-desk-dropdown-menu-item",
        "data-slot": "dropdown-menu-item",
        "data-variant": "default"
      })
      yield* play.expect(shortcut).toHaveAttributes({
        class: "review-desk-dropdown-menu-shortcut",
        "data-slot": "dropdown-menu-shortcut"
      })
      yield* play.expect(shortcut).toHaveText(labels.shortcut)
      yield* play.expect(remove).toHaveAttributes({
        class: "review-desk-dropdown-menu-item",
        "data-slot": "dropdown-menu-item",
        "data-variant": "destructive",
        "data-inset": "true",
        "aria-disabled": "true"
      })
      yield* play.expect(checkbox).toHaveAttributes({
        class: "review-desk-dropdown-menu-item review-desk-dropdown-menu-checkbox-item",
        "data-slot": "dropdown-menu-checkbox-item",
        "aria-checked": "false"
      })
      yield* play.expect(checkboxIndicator).toHaveAttributes({
        class: "review-desk-dropdown-menu-indicator",
        "data-slot": "dropdown-menu-checkbox-item-indicator",
        "aria-hidden": "true"
      })
      yield* play.expect(radioGroup).toHaveAttributes({
        class: "review-desk-dropdown-menu-radio-group",
        "data-slot": "dropdown-menu-radio-group",
        role: "group"
      })
      yield* play.expect(radioNormal).toHaveAttributes({
        class: "review-desk-dropdown-menu-item review-desk-dropdown-menu-radio-item",
        "data-slot": "dropdown-menu-radio-item",
        "aria-checked": "true"
      })
      yield* play.expect(radioFast).toHaveAttributes({
        class: "review-desk-dropdown-menu-item review-desk-dropdown-menu-radio-item",
        "data-slot": "dropdown-menu-radio-item",
        "data-inset": "true",
        "aria-checked": "false"
      })
      yield* play.expect(separator).toHaveAttributes({
        class: "review-desk-dropdown-menu-separator",
        "data-slot": "dropdown-menu-separator",
        role: "separator"
      })

      yield* play.focus(archive)
      yield* play.press("Escape")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
      // The DOM mount restores focus. The browser suite verifies its target.

      yield* play.click(trigger)
      yield* play.focus(archive)
      yield* play.press("Enter")
      yield* play.expect(HtmlLocator.role("status")).toHaveText("item:archive")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")

      yield* play.click(trigger)
      yield* play.keydown(remove, "Enter")
      yield* play.expect(HtmlLocator.role("status")).toHaveText("item:archive")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")

      yield* play.keydown(checkbox, "Enter")
      yield* play.expect(HtmlLocator.role("status")).toHaveText("wrap:on")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(checkbox).toHaveAttribute("aria-checked", "true")
      yield* play.expect(checkboxIndicator).toHaveAttribute("data-checked")

      yield* play.keydown(radioFast, "Enter")
      yield* play.expect(HtmlLocator.role("status")).toHaveText("speed:fast")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(radioNormal).toHaveAttribute("aria-checked", "false")
      yield* play.expect(radioFast).toHaveAttribute("aria-checked", "true")

      play.root.setProps({ language: "en" })
      yield* play.expect(
        HtmlLocator.role("button", { name: words.en.trigger })
      ).toExist()
      yield* play.expect(
        HtmlLocator.role("menuitemradio", { name: words.en.fast })
      ).toHaveAttribute("aria-checked", "true")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("navigates into a submenu and returns its pick to the caller", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DemoMenu, { language: "en" })
      const testHost = yield* TestHost.TestHost
      const labels = words.en
      const trigger = HtmlLocator.role("button", { name: labels.trigger })
      const share = HtmlLocator.role("menuitem", { name: labels.share })
      const subContent = Locator.attr("data-slot", "dropdown-menu-sub-content")
      const email = Locator.attr("data-menu-item", "email")
      const chevron = Locator.attr("points", "9 18 15 12 9 6")

      yield* play.click(trigger)
      expect(trackMenuOptionsOf(testHost)).toStrictEqual([
        {
          side: "bottom",
          align: "start",
          sideOffset: 4,
          alignOffset: 0
        }
      ])
      yield* play.expect(share).toHaveAttributes({
        "data-slot": "dropdown-menu-sub-trigger",
        "aria-haspopup": "menu",
        "aria-expanded": "false"
      })
      yield* play.expect(subContent).toHaveAttributes({
        class: "review-desk-dropdown-menu-content review-desk-dropdown-menu-sub-content",
        "data-slot": "dropdown-menu-sub-content",
        "data-align": "start",
        "data-side": "inline-end"
      })

      yield* play.focus(share)
      yield* play.press("ArrowRight")

      yield* play.expect(share).toHaveAttribute("aria-expanded", "true")
      yield* play.expect(subContent).toHaveAttribute("data-open")
      yield* play.expect(chevron).toExist()
      const options = trackMenuOptionsOf(testHost)
      expect(options).toContainEqual({
        side: "bottom",
        align: "start",
        sideOffset: 4,
        alignOffset: 0
      })
      expect(options).toContainEqual({
        side: "inline-end",
        align: "start",
        sideOffset: 0,
        alignOffset: -3
      })

      yield* play.focus(email)
      yield* play.press("Enter")
      yield* play.expect(HtmlLocator.role("status")).toHaveText("sub:email")
      yield* play.expect(trigger).toHaveAttribute("aria-expanded", "false")
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps explicit positioning props over the shared defaults", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(PositionedMenu, {})
      const testHost = yield* TestHost.TestHost
      const trigger = HtmlLocator.role("button", {
        name: "Open positioned menu"
      })
      const content = Locator.attr("data-slot", "dropdown-menu-content")

      yield* play.click(trigger)
      yield* play.expect(content).toHaveAttributes({
        "data-align": "end",
        "data-side": "top"
      })
      expect(trackMenuOptionsOf(testHost)).toStrictEqual([
        {
          side: "top",
          align: "end",
          sideOffset: 12,
          alignOffset: 7
        }
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
