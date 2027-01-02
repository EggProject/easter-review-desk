import { FocusGroupInput } from "@easter-review-desk/ui-input-group/input-group"
import { describe, expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay, HtmlScene } from "effect/ui/html/testing"
import { DialogDismissReason } from "effect/ui/kit"
import { Locator, TestHost } from "effect/ui/testing"
import {
  Command,
  CommandDialog,
  CommandDialogEvents,
  CommandEmpty,
  CommandEvents,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from "../src/command.ts"

const words = {
  hu: {
    keys: "Ugrás",
    palette: "Parancspaletta",
    commandSearch: "Parancsok keresése",
    inbox: "Beérkező",
    decisions: "Döntések",
    sidebar: "Navigáció",
    empty: "Nincs találat",
    suggestions: "Javaslatok"
  },
  en: {
    keys: "Go",
    palette: "Command palette",
    commandSearch: "Search commands",
    inbox: "Inbox",
    decisions: "Decisions",
    sidebar: "Navigation",
    empty: "No results",
    suggestions: "Suggestions"
  }
} as const

const HarnessMessage = UiSchema.TaggedEnum({
  RequestedOpenPalette: {},
  RequestedCloseDialog: { reason: DialogDismissReason },
  SettledDialog: { open: Schema.Boolean },
  CommandQueryChanged: { query: Schema.String },
  CommandPicked: { value: Schema.String }
})

const Harness = Html.component({
  name: "CommandHarness",
  props: Schema.Struct({
    language: Schema.Literals(["hu", "en"]),
    rejectClose: Schema.Boolean,
    disableInbox: Schema.optional(Schema.Boolean)
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    selection: Schema.String
  }),
  message: HarnessMessage,
  events: CommandEvents
}).make({
  init: () => ({ open: false, selection: "" }),
  update: {
    RequestedOpenPalette: ($) => $.evolve({ open: true }),
    RequestedCloseDialog: ($) =>
      $.props.rejectClose ? $.model : $.evolve({ open: false }),
    SettledDialog: ($) => $.model,
    CommandQueryChanged: ($, { query }) =>
      $.emit(CommandEvents.QueryChanged({ query })),
    CommandPicked: ($, { value }) =>
      $.evolve({ selection: value, open: false }).emit(
        CommandEvents.Picked({ value })
      )
  },
  view: (h, model) => {
    const labels = words[h.props.language]
    const items = [
      { value: labels.inbox, label: labels.inbox, group: "navigation", disabled: h.props.disableInbox === true },
      {
        value: labels.decisions,
        label: labels.decisions,
        group: "navigation"
      }
    ]
    return h.div.class("command-harness").children(
      h.button
        .attr("type", "button")
        .on("click", HarnessMessage.RequestedOpenPalette())
        .children(labels.keys),
      h.p
        .attr("role", "status")
        .attr("data-role", "selection")
        .children(model.selection),
      CommandDialog(h, {
        props: {
          open: model.open,
          title: labels.palette,
          description: labels.commandSearch
        },
        onEmit: {
          RequestedClose: ({ reason }) =>
            HarnessMessage.RequestedCloseDialog({ reason }),
          Settled: ({ open }) => HarnessMessage.SettledDialog({ open })
        },
        children: Command(h, {
          props: { items },
          onEmit: {
            QueryChanged: ({ query }) =>
              HarnessMessage.CommandQueryChanged({ query }),
            Picked: ({ value }) =>
              HarnessMessage.CommandPicked({ value })
          },
          view: (command) =>
            command.root(h.div).children(
              CommandInput(h, command, { placeholder: labels.keys }),
              CommandList(h, command, { label: labels.suggestions }).children(
                CommandEmpty(h, command).children(labels.empty),
                CommandGroup(h, command, {
                  group: "navigation",
                  heading: labels.sidebar
                }).children(
                  CommandItem(h, command, { value: labels.inbox }).children(
                    labels.inbox
                  ),
                  CommandItem(h, command, { value: labels.decisions }).children(
                    labels.decisions
                  )
                )
              )
            )
        })
      })
    )
  }
})

const DialogHarnessMessage = UiSchema.TaggedEnum({
  OpenedPalette: {},
  RequestedCloseDialog: { reason: DialogDismissReason },
  SettledDialog: { open: Schema.Boolean }
})

const DialogHarness = Html.component({
  name: "CommandDialogHarness",
  model: Schema.Struct({
    open: Schema.Boolean,
    lastReason: Schema.String
  }),
  message: DialogHarnessMessage,
  events: CommandDialogEvents
}).make({
  init: () => ({ open: false, lastReason: "" }),
  update: {
    OpenedPalette: ($) => $.evolve({ open: true }),
    RequestedCloseDialog: ($, { reason }) =>
      $.evolve({ open: false, lastReason: reason }).emit(
        CommandDialogEvents.RequestedClose({ reason })
      ),
    SettledDialog: ($, { open }) =>
      $.emit(CommandDialogEvents.Settled({ open }))
  },
  view: (h, model) =>
    h.div.children(
      h.button
        .attr("type", "button")
        .on("click", DialogHarnessMessage.OpenedPalette())
        .children("Open palette"),
      h.p.attr("data-role", "close-reason").children(model.lastReason),
      CommandDialog(h, {
        props: {
          open: model.open,
          title: "Palette",
          description: "Search commands"
        },
        onEmit: {
          RequestedClose: ({ reason }) =>
            DialogHarnessMessage.RequestedCloseDialog({ reason }),
          Settled: ({ open }) => DialogHarnessMessage.SettledDialog({ open })
        },
        children: h.p("Palette body")
      })
    )
})

const NavigationHarnessMessage = UiSchema.TaggedEnum({
  QueryChanged: { query: Schema.String },
  RequestedOpenPalette: {},
  CommandPicked: { value: Schema.String }
})

const NavigationHarness = Html.component({
  name: "CommandNavigationHarness",
  props: Schema.Struct({ includeQueue: Schema.Boolean }),
  model: Schema.Struct({
    open: Schema.Boolean,
    picked: Schema.String
  }),
  message: NavigationHarnessMessage,
  events: CommandEvents
}).make({
  init: () => ({ open: false, picked: "" }),
  update: {
    RequestedOpenPalette: ($) => $.evolve({ open: true }),
    QueryChanged: ($, { query }) => $.emit(CommandEvents.QueryChanged({ query })),
    CommandPicked: ($, { value }) =>
      $.evolve({ picked: value, open: false }).emit(
        CommandEvents.Picked({ value })
      )
  },
  view: (h, model) => {
    const items = [
      { value: "Inbox", label: "Inbox", group: "navigation" },
      {
        value: "Decisions",
        label: "Decisions",
        group: "navigation",
        disabled: true
      },
      { value: "Submissions", label: "Submissions", group: "navigation" },
      ...(h.props.includeQueue
        ? [{ value: "Queue", label: "Queue", group: "navigation" }]
        : [])
    ]
    return h.div.class("command-navigation-harness").children(
      h.button
        .attr("type", "button")
        .on("click", NavigationHarnessMessage.RequestedOpenPalette())
        .children("Open commands"),
      h.p.attr("data-role", "picked").children(model.picked),
      CommandDialog(h, {
        props: {
          open: model.open,
          title: "Command palette",
          description: "Search commands"
        },
        onEmit: {
          RequestedClose: () => undefined,
          Settled: () => undefined
        },
        children: Command(h, {
          props: { items },
          onEmit: {
            QueryChanged: ({ query }) => NavigationHarnessMessage.QueryChanged({ query }),
            Picked: ({ value }) =>
              NavigationHarnessMessage.CommandPicked({ value })
          },
          view: (command) =>
            command.root(h.div).children(
              CommandInput(h, command, { placeholder: "Search commands" }),
              CommandList(h, command, { label: "Suggestions" }).children(
                CommandEmpty(h, command).children("No results"),
                CommandGroup(h, command, {
                  group: "navigation",
                  heading: "Navigation"
                }).children(
                  CommandItem(h, command, { value: "Inbox" }).children("Inbox"),
                  CommandItem(h, command, { value: "Decisions" }).children(
                    "Decisions"
                  ),
                  CommandItem(h, command, { value: "Submissions" }).children(
                    "Submissions"
                  ),
                  ...(h.props.includeQueue
                    ? [
                        CommandItem(h, command, { value: "Queue" }).children(
                          "Queue"
                        )
                      ]
                    : [])
                )
              )
            )
        })
      })
    )
  }
})

const Showcase = Html.component({
  name: "CommandShowcase",
  model: Schema.Struct({}),
  message: Schema.Never
}).make({
  init: () => ({}),
  update: ($) => $.model,
  view: (h) =>
    Command(h, {
      props: {
        items: [
          { value: "inbox", label: "Inbox", group: "navigation" },
          { value: "decisions", label: "Decisions", group: "navigation" }
        ]
      },
      onEmit: {
        QueryChanged: () => undefined,
        Picked: () => undefined
      },
      view: (command) =>
        command.root(h.div).children(
          CommandInput(h, command, { placeholder: "Search" }),
          CommandList(h, command, { label: "Suggestions" }).children(
            CommandEmpty(h, command).children("No results"),
            CommandGroup(h, command, {
              group: "navigation",
              heading: "Navigate"
            }).children(
              CommandItem(h, command, { value: "inbox" }).children("Inbox"),
              CommandItem(h, command, { value: "decisions" }).children(
                "Decisions"
              )
            )
          )
        )
    })
})

describe("Command", () => {
  it.effect("renders its static parts, slots and labels in a scene", () =>
    Effect.gen(function*() {
      const scene = yield* HtmlScene.make(Showcase, {})
      const root = Locator.attr("data-slot", "command")
      const wrapper = Locator.attr("data-slot", "command-input-wrapper")
      const inputGroup = Locator.attr("data-slot", "input-group")
      const addon = Locator.attr("data-slot", "input-group-addon")
      const icon = Locator.attr("class", "review-desk-command-input-icon")
      const input = HtmlLocator.role("combobox")
      const list = Locator.attr("data-slot", "command-list")
      const empty = Locator.attr("data-slot", "command-empty")
      const group = Locator.attr("data-slot", "command-group")
      const heading = Locator.text("Navigate")
      const inbox = HtmlLocator.role("option", { name: "Inbox" })

      scene
        .expectMount(addon, FocusGroupInput({}))
        .expect(root)
        .toHaveAttribute("class", "review-desk-command")
        .expect(wrapper)
        .toHaveAttribute("class", "review-desk-command-input-wrapper")
        .expect(inputGroup)
        .toHaveAttribute(
          "class",
          "review-desk-input-group review-desk-command-input-group"
        )
        .expect(addon)
        .toHaveAttribute(
          "class",
          "review-desk-input-group-addon review-desk-command-input-addon"
        )
        .expect(icon)
        .toExist()
        .expect(input)
        .toHaveAttributes({
          "data-slot": "command-input",
          placeholder: "Search"
        })
        .expect(input)
        .toHaveAttribute("class", /review-desk-command-input/)
        .expect(input)
        .toHaveValue("")
        .expect(list)
        .toHaveAttributes({
          class: "review-desk-command-list",
          role: "listbox",
          "aria-label": "Suggestions"
        })
        .expect(empty)
        .toHaveAttribute("class", "review-desk-command-empty")
        .expect(Locator.text("No results"))
        .toBeAbsent()
        .expect(group)
        .toHaveAttribute("class", "review-desk-command-group")
        .expect(heading)
        .toHaveAttribute("class", "review-desk-command-group-label")
        .expect(inbox)
        .toHaveAttributes({
          class: "review-desk-command-item",
          "data-slot": "command-item"
        })
        .expect(Locator.attr("data-slot", "command-item"))
        .toHaveCount(2)
    }))

  it.effect("activates the highlighted first command on Enter, including when the first row is disabled", () =>
    Effect.gen(function*() {
      const labels = words.en
      for (const disableInbox of [false, true]) {
        const play = yield* HtmlPlay.make(Harness, { language: "en", rejectClose: false, disableInbox })
        yield* play.click(HtmlLocator.role("button", { name: labels.keys }))
        const first = disableInbox ? labels.decisions : labels.inbox
        yield* play.expect(HtmlLocator.role("option", { name: first })).toHaveAttribute("data-highlighted")
        yield* play.keydown(HtmlLocator.role("combobox"), "Enter")
        yield* play.expect(HtmlLocator.role("dialog", { name: labels.palette })).toBeAbsent()
        expect(play.root.emitted).toStrictEqual([CommandEvents.Picked({ value: first })])
      }
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("steps over a disabled command with the arrow keys and runs only the enabled one", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavigationHarness, {
        includeQueue: false
      })
      const open = HtmlLocator.role("button", { name: "Open commands" })
      const dialog = HtmlLocator.role("dialog", { name: "Command palette" })
      const input = HtmlLocator.role("combobox")
      const inbox = HtmlLocator.role("option", { name: "Inbox" })
      const decisions = HtmlLocator.role("option", { name: "Decisions" })
      const submissions = HtmlLocator.role("option", {
        name: "Submissions"
      })

      yield* play.click(open)
      yield* play.expect(dialog).toExist()
      const inboxId = play.root.get(inbox).attrs?.id
      const submissionsId = play.root.get(submissions).attrs?.id
      expect(inboxId).toBeDefined()
      expect(submissionsId).toBeDefined()
      yield* play.expect(inbox).toHaveAttribute("data-highlighted")
      yield* play.expect(decisions).toHaveAttribute("data-highlighted", false)
      yield* play.expect(submissions).toHaveAttribute(
        "data-highlighted",
        false
      )
      yield* play.expect(input).toHaveAttribute(
        "aria-activedescendant",
        inboxId ?? ""
      )

      yield* play.keydown(input, "ArrowDown")
      yield* play.expect(inbox).toHaveAttribute("data-highlighted", false)
      yield* play.expect(decisions).toHaveAttribute("data-highlighted", false)
      yield* play.expect(submissions).toHaveAttribute("data-highlighted")
      yield* play.expect(input).toHaveAttribute(
        "aria-activedescendant",
        submissionsId ?? ""
      )

      yield* play.keydown(input, "ArrowUp")
      yield* play.expect(inbox).toHaveAttribute("data-highlighted")
      yield* play.expect(decisions).toHaveAttribute("data-highlighted", false)
      yield* play.expect(submissions).toHaveAttribute(
        "data-highlighted",
        false
      )
      yield* play.expect(input).toHaveAttribute(
        "aria-activedescendant",
        inboxId ?? ""
      )

      yield* play.keydown(input, "ArrowDown")
      yield* play.expect(submissions).toHaveAttribute("data-highlighted")
      yield* play.keydown(input, "Enter")
      yield* play.expect(dialog).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-role", "picked"))
        .toHaveText("Submissions")
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.Picked({ value: "Submissions" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("steps over a disabled command in a filtered list", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(NavigationHarness, {
        includeQueue: true
      })
      const open = HtmlLocator.role("button", { name: "Open commands" })
      const dialog = HtmlLocator.role("dialog", { name: "Command palette" })
      const input = HtmlLocator.role("combobox")
      const inbox = HtmlLocator.role("option", { name: "Inbox" })
      const decisions = HtmlLocator.role("option", { name: "Decisions" })
      const submissions = HtmlLocator.role("option", {
        name: "Submissions"
      })
      const queue = Locator.attr("data-combobox-item", "Queue")

      yield* play.click(open)
      yield* play.type(input, "i")
      const submissionsId = play.root.get(submissions).attrs?.id
      expect(submissionsId).toBeDefined()
      yield* play.expect(queue).toHaveAttribute("hidden")
      yield* play.expect(inbox).toHaveAttribute("data-highlighted")
      yield* play.expect(decisions).toHaveAttribute("data-highlighted", false)
      yield* play.expect(submissions).toHaveAttribute(
        "data-highlighted",
        false
      )

      yield* play.keydown(input, "ArrowDown")
      yield* play.expect(inbox).toHaveAttribute("data-highlighted", false)
      yield* play.expect(decisions).toHaveAttribute("data-highlighted", false)
      yield* play.expect(submissions).toHaveAttribute("data-highlighted")
      yield* play.expect(input).toHaveAttribute(
        "aria-activedescendant",
        submissionsId ?? ""
      )

      yield* play.keydown(input, "ArrowUp")
      yield* play.expect(inbox).toHaveAttribute("data-highlighted")
      yield* play.expect(decisions).toHaveAttribute("data-highlighted", false)
      yield* play.expect(submissions).toHaveAttribute(
        "data-highlighted",
        false
      )

      yield* play.keydown(input, "ArrowDown")
      yield* play.expect(submissions).toHaveAttribute("data-highlighted")
      yield* play.keydown(input, "Enter")
      yield* play.expect(dialog).toBeAbsent()
      yield* play
        .expect(Locator.attr("data-role", "picked"))
        .toHaveText("Submissions")
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: "i" }),
        CommandEvents.Picked({ value: "Submissions" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("picks a clicked exact match once and ignores Enter on an empty result", () =>
    Effect.gen(function*() {
      const labels = words.en
      const play = yield* HtmlPlay.make(Harness, { language: "en", rejectClose: false })
      yield* play.click(HtmlLocator.role("button", { name: labels.keys }))
      const input = HtmlLocator.role("combobox")
      yield* play.type(input, "0000000")
      yield* play.keydown(input, "Enter")
      yield* play.expectIgnored()
      yield* play.expect(Locator.text(labels.empty)).toExist()
      yield* play.type(input, labels.decisions)
      yield* play.click(HtmlLocator.role("option", { name: labels.decisions }))
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: "0000000" }),
        CommandEvents.QueryChanged({ query: labels.decisions }),
        CommandEvents.Picked({ value: labels.decisions })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("opens the dialog, filters the grouped list and picks with Enter", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        language: "hu",
        rejectClose: false
      })
      const labels = words.hu
      const openButton = HtmlLocator.role("button", { name: labels.keys })
      const dialog = HtmlLocator.role("dialog", { name: labels.palette })
      const input = HtmlLocator.role("combobox")
      const status = Locator.attr("data-role", "selection")
      const emptyText = Locator.text(labels.empty)
      const inbox = Locator.attr("data-combobox-item", labels.inbox)
      const decisions = Locator.attr("data-combobox-item", labels.decisions)
      const group = Locator.attr("data-slot", "command-group")

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(openButton)
      yield* play.expect(dialog).toExist()
      yield* play.expect(dialog).toHaveAttribute("data-slot", "dialog-content")
      yield* play.expect(Locator.attr("data-slot", "dialog-title")).toHaveText(
        labels.palette
      )
      yield* play
        .expect(Locator.attr("data-slot", "dialog-description"))
        .toHaveText(labels.commandSearch)
      yield* play.expect(Locator.attr("data-slot", "dialog-overlay")).toExist()
      yield* play.expect(Locator.attr("data-slot", "command")).toHaveAttribute(
        "data-slot",
        "command"
      )
      yield* play.expect(Locator.attr("data-slot", "command-list")).toHaveAttributes({
        class: "review-desk-command-list",
        "aria-label": labels.suggestions
      })
      yield* play.expect(input).toHaveAttributes({
        "data-slot": "command-input",
        placeholder: labels.keys
      })
      yield* play.expect(input).toHaveValue("")
      yield* play
        .expect(HtmlLocator.role("option", { name: labels.inbox }))
        .toExist()
      yield* play
        .expect(HtmlLocator.role("option", { name: labels.decisions }))
        .toExist()
      yield* play.expect(Locator.text(labels.sidebar)).toExist()
      yield* play.expect(emptyText).toBeAbsent()
      yield* play.expect(inbox).toHaveAttribute("hidden", false)
      yield* play.expect(decisions).toHaveAttribute("hidden", false)

      yield* play.type(input, "0000000")
      yield* play.expect(input).toHaveValue("0000000")
      yield* play.expect(emptyText).toExist()
      yield* play.expect(inbox).toHaveAttribute("hidden")
      yield* play.expect(decisions).toHaveAttribute("hidden")
      yield* play.expect(group).toHaveAttribute("hidden")

      yield* play.type(input, labels.decisions)
      yield* play.expect(inbox).toHaveAttribute("hidden")
      yield* play.expect(decisions).toHaveAttribute("hidden", false)
      yield* play.expect(decisions).toHaveAttribute("data-highlighted")
      yield* play.expect(group).toHaveAttribute("hidden", false)
      yield* play.expect(emptyText).toBeAbsent()

      yield* play.keydown(input, "Enter")
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(status).toHaveText(labels.decisions)
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: "0000000" }),
        CommandEvents.QueryChanged({ query: labels.decisions }),
        CommandEvents.Picked({ value: labels.decisions })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("focuses the search field when the search icon is clicked", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        language: "en",
        rejectClose: false
      })
      const labels = words.en
      const dialog = HtmlLocator.role("dialog", { name: labels.palette })
      const input = HtmlLocator.role("combobox")
      const icon = Locator.attr("class", "review-desk-command-input-icon")

      yield* play.click(HtmlLocator.role("button", { name: labels.keys }))
      yield* play.expect(dialog).toExist()
      yield* play.expect(icon).toExist()

      yield* play.click(icon)
      yield* play.expect(input).toBeFocused()

      yield* play.type(input, labels.inbox)
      yield* play.expect(input).toHaveValue(labels.inbox)
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: labels.inbox })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("keeps the query and the dialog open when the consumer declines a close", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(Harness, {
        language: "hu",
        rejectClose: true
      })
      const labels = words.hu
      const openButton = HtmlLocator.role("button", { name: labels.keys })
      const dialog = HtmlLocator.role("dialog", { name: labels.palette })
      const input = HtmlLocator.role("combobox")
      const overlay = Locator.attr("data-slot", "dialog-overlay")
      const status = Locator.attr("data-role", "selection")

      yield* play.click(openButton)
      yield* play.expect(dialog).toExist()
      yield* play.type(input, labels.decisions)
      yield* play
        .expect(HtmlLocator.role("option", { name: labels.decisions }))
        .toExist()

      yield* play.fire(input, "keyup", { key: "Escape" })
      yield* play.expect(input).toHaveValue(labels.decisions)
      yield* play
        .expect(HtmlLocator.role("option", { name: labels.decisions }))
        .toExist()
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: labels.decisions })
      ])

      yield* play.click(overlay)
      yield* play.expect(dialog).toExist()
      yield* play.expect(input).toHaveValue(labels.decisions)
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: labels.decisions })
      ])

      yield* play.keydown(input, "Enter")
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(status).toHaveText(labels.decisions)
      expect(play.root.emitted).toStrictEqual([
        CommandEvents.QueryChanged({ query: labels.decisions }),
        CommandEvents.Picked({ value: labels.decisions })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )

  it.effect("reports the dialog close reason and closes on an outside press", () =>
    Effect.gen(function*() {
      const play = yield* HtmlPlay.make(DialogHarness, {})
      const openButton = HtmlLocator.role("button", {
        name: "Open palette"
      })
      const dialog = HtmlLocator.role("dialog", { name: "Palette" })
      const overlay = Locator.attr("data-slot", "dialog-overlay")
      const reason = Locator.attr("data-role", "close-reason")

      yield* play.expect(dialog).toBeAbsent()
      yield* play.click(openButton)
      yield* play.expect(dialog).toExist()
      yield* play.expect(Locator.text("Palette body")).toExist()
      yield* play.expect(overlay).toExist()

      yield* play.click(overlay)
      yield* play.expect(dialog).toBeAbsent()
      yield* play.expect(reason).toHaveText("outside-press")
      expect(play.root.emitted).toStrictEqual([
        CommandDialogEvents.RequestedClose({ reason: "outside-press" })
      ])
    }).pipe(Effect.scoped, Effect.provide(TestHost.layer()))
  )
})
