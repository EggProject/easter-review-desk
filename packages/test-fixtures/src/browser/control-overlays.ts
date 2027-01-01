import { CompareSlider } from "@easter-review-desk/ui-compare-slider/compare-slider"
import { DropdownMenu } from "@easter-review-desk/ui-dropdown-menu/dropdown-menu"
import { ReviewDeskLogo } from "@easter-review-desk/ui-review-desk-logo/review-desk-logo"
import { Sheet, SheetHeader } from "@easter-review-desk/ui-sheet/sheet"
import { Tooltip, TooltipProvider } from "@easter-review-desk/ui-tooltip/tooltip"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { ExampleProps } from "./control-samples.ts"

const Message = UiSchema.TaggedEnum({
  Menu: { open: Schema.Boolean },
  Selected: { value: Schema.String },
  Sheet: { open: Schema.Boolean },
})

export const ControlOverlays = Html.component({
  name: "ControlOverlays",
  props: ExampleProps,
  model: Schema.Struct({ menu: Schema.Boolean, selection: Schema.String, sheet: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ menu: false, selection: "", sheet: false }),
  update: {
    Menu: ($, { open }) => $.evolve({ menu: open }),
    Selected: ($, { value }) => $.evolve({ selection: value }),
    Sheet: ($, { open }) => $.evolve({ sheet: open }),
  },
  view: (h, model) => {
    const { images, labels, onEscape } = h.props
    const group = "decisions"
    const items = [labels.accept, labels.change].map(label => ({ group, label, value: label }))
    const image = (side: "before" | "after") => h.div.class("control-example-image").attr("data-side", side).children(
      ReviewDeskLogo(h, { images, variant: side === "before" ? "mark" : "wordmark" }).class("control-example-logo"),
    )
    return h.div.class("control-example-group").children(
      h.div.attr("data-example", "dropdown-menu").children(
        DropdownMenu(h, {
          props: { open: model.menu, items, ...(onEscape === "none" ? { finalFocus: false } : {}) },
          onEmit: event => {
            switch (event._tag) {
              case "RequestedOpen": return Message.Menu({ open: true })
              case "RequestedClose":
                return onEscape === "refuse" && event.reason === "escape-key" ? undefined : Message.Menu({ open: false })
              case "Picked": return Message.Selected({ value: event.value })
              default: return undefined
            }
          },
          view: menu => h.div(
            menu.trigger({ element: h.button }).children(labels.decisions),
            onEscape === "target" ? menu.finalFocus(h.button).children(labels.change) : undefined,
            menu.portal(h.div).children(
              menu.content(h.div).children(
                menu.group({ element: h.div, group }).children(
                  menu.label({ element: h.div.attr("hidden", ""), group }).children(labels.decisions),
                  items.map(item => menu.item({ element: h.div, value: item.value }).children(item.label)),
                ),
              ),
            ),
          ),
        }),
        h.output.children(model.selection),
      ),
      h.div.attr("data-example", "sheet").children(
        Sheet(h, {
          props: { open: model.sheet },
          onEmit: {
            RequestedOpen: () => Message.Sheet({ open: true }),
            RequestedClose: () => Message.Sheet({ open: false }),
            Settled: () => undefined,
          },
          view: sheet => h.div(
            sheet.trigger(h.button).children(labels.sidebar),
            sheet.portal(h.div)?.children(
              sheet.backdrop(h.div),
              sheet.popup(h.div).children(
                SheetHeader(h).children(
                  sheet.title(h.h2).children(labels.inbox),
                  sheet.description(h.p).children(labels.empty),
                ),
                sheet.close(h.button.class("review-desk-sheet-close")).attr("aria-label", labels.close).children(
                  h.svg.attrs({
                    "aria-hidden": "true", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
                    "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round",
                  }).children(h.path.attr("d", "M18 6 6 18"), h.path.attr("d", "m6 6 12 12")),
                ),
              ),
            ),
          ),
        }),
      ),
      h.div.attr("data-example", "tooltip").children(
        TooltipProvider(h, {
          children: [
            Tooltip(h, {
              props: { delay: 0 },
              onEmit: () => undefined,
              view: tooltip => h.div(
                tooltip.trigger(h.button).children(labels.keys),
                tooltip.positioner(h.div).children(
                  tooltip.popup(h.div).children(tooltip.arrow(h.div), labels.enter),
                ),
              ),
            }),
          ],
        }),
      ),
      h.div.attr("data-example", "compare-slider").children(
        CompareSlider(h, {
          props: { label: labels.current, beforeLabel: labels.current, afterLabel: labels.change },
          onEmit: () => undefined,
          slots: { before: image("before"), after: image("after"), handle: h.span },
        }),
      ),
    )
  },
})
