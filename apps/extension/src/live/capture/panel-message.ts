import type { MarkColor } from "@easter-review-desk/contract/domain/mark"
import { MARK_ID_LIMIT, MARK_SELECTOR_LIMIT } from "@easter-review-desk/contract/extension/mark-limits"
import { isColor } from "@easter-review-desk/mark-engine/palette"
import * as z from "zod/mini"

export const livePanelPort = "live-panel"
export const defaultMarkColor: MarkColor = "blue"

// Match Effect Schema's UTF-16 length limit. Zod maxLength counts Unicode code points.
const id = z.string().check(z.refine((value: string) => value.length <= MARK_ID_LIMIT))
const color = z.custom<MarkColor>((value: unknown) => typeof value === "string" && isColor(value))
const coordinate = z.number().check(z.minimum(0), z.maximum(1))
const overlayMark = z.object({
  id,
  color,
  selector: z.string().check(z.refine((value: string) => value.length <= MARK_SELECTOR_LIMIT)),
  fractions: z.object({ x: coordinate, y: coordinate, w: coordinate, h: coordinate }),
})

export type OverlayMark = z.infer<typeof overlayMark>

const panelMessage = z.discriminatedUnion("live", [
  z.object({ live: z.literal("restore"), marks: z.array(overlayMark) }),
  z.object({ live: z.literal("mode"), picking: z.boolean() }),
  z.object({ live: z.literal("accepted"), id }),
  z.object({ live: z.literal("color"), id, color }),
  z.object({ live: z.literal("discarded"), id }),
  z.object({ live: z.literal("remove"), id }),
  z.object({ live: z.literal("clear") }),
])

export type PanelMessage = z.infer<typeof panelMessage>

export function decodePanelMessage(value: unknown): PanelMessage | undefined {
  return panelMessage.safeParse(value).data
}
