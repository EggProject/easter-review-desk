import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"

/**
 * Splits the caller's localized pixel width into its number and unit text
 * nodes without adding an element between them. The caller supplies the
 * translated text, such as the result of `editors.pixels`, and places the
 * returned text nodes in the surrounding content.
 */
export const PixelWidth = <Message>(
  h: Html.H<Message>,
  text: string
): ReadonlyArray<View.Text> =>
  text
    .split(/(?= px$)/u)
    .filter((part) => part !== "")
    .map((part) => h.text(part))
