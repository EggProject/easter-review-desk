import { Input } from "@easter-review-desk/ui-input/input"
import type {
  InputElement,
  InputOptions,
  InputProps
} from "@easter-review-desk/ui-input/input"
import { Effect } from "effect"
import { Mount } from "effect/ui"
import type { Html } from "effect/ui/html"

export type { InputElement, InputProps }

export type InputGroupAlign =
  | "inline-start"
  | "inline-end"
  | "block-start"
  | "block-end"

export type InputGroupInputOptions<Msg, R = never> = InputOptions<Msg, R>

/**
 * The container of a single input and its additions shared by the review
 * clients. It renders the original `role="group"` wrapper with
 * `data-slot="input-group"`; the caller composes the addon and input parts as
 * children. Its styles focus and invalidate the border with the control.
 */
export const InputGroup = <Message>(h: Html.Tags<Message>) =>
  h.div
    .class("review-desk-input-group")
    .attr("data-slot", "input-group")
    .attr("role", "group")

export const FocusGroupInput = Mount.make("FocusGroupInput", {}, (addon: HTMLDivElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const controller = new AbortController()
      addon.addEventListener("click", event => {
        if (event.target instanceof Element && !event.target.closest("button")) {
          addon.parentElement?.querySelector("input")?.focus()
        }
      }, { signal: controller.signal })
      return controller
    }),
    controller => Effect.sync(() => { controller.abort() })
  ).pipe(Effect.andThen(Effect.never))
)

/**
 * A start or end addition of an input group, holding icons, key hints or
 * plain text. The caller supplies translated content as children. The default
 * alignment is `inline-start`.
 */
export const InputGroupAddon = <Message>(
  h: Html.Tags<Message>,
  align: InputGroupAlign = "inline-start"
) =>
  h.div
    .class("review-desk-input-group-addon")
    .attr("data-slot", "input-group-addon")
    .attr("data-align", align)
    .attr("role", "group")
    .onMount(FocusGroupInput({}))

/**
 * The input inside an input group. It wraps the shared `Input` from
 * `@easter-review-desk/ui-input/input` and keeps its controlled value, input
 * event and disabled handling, adding the original `data-slot` and group
 * styles. Native attributes such as `id`, `type` and `placeholder` stay with
 * the caller, and a label points at its `id`.
 */
export const InputGroupInput = <Msg, R = never>(
  h: { readonly input: InputElement<Msg> },
  options: InputGroupInputOptions<Msg, R>
): InputElement<Msg, R> =>
  Input(h, options)
    .class("review-desk-input-group-input")
    .attr("data-slot", "input-group-control")
