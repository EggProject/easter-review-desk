import type { MarkColor } from "@easter-review-desk/contract/domain/mark"
import { MARK_ID_LIMIT } from "@easter-review-desk/contract/extension/mark-limits"
import { isColor } from "@easter-review-desk/mark-engine/palette"
import * as z from "zod/mini"

export const livePanelPort = "live-panel"
export const defaultMarkColor: MarkColor = "blue"

// Match Effect Schema's UTF-16 length limit. Zod maxLength counts Unicode code points.
const id = z.string().check(z.refine((value: string) => value.length <= MARK_ID_LIMIT))
const color = z.custom<MarkColor>((value: unknown) => typeof value === "string" && isColor(value))

const panelMessage = z.discriminatedUnion("live", [
  z.object({ live: z.literal("mode"), picking: z.boolean() }),
  z.object({ live: z.literal("accepted"), id }),
  z.object({ live: z.literal("color"), id, color }),
  z.object({ live: z.literal("discarded"), id }),
])

export type PanelMessage = z.infer<typeof panelMessage>

export function decodePanelMessage(value: unknown): PanelMessage | undefined {
  return panelMessage.safeParse(value).data
}
