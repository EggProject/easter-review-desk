import { fileURLToPath } from "node:url"
import type { SubmitRequest } from "@easter-review-desk-mcp/contract/http/submissions/requests"
import sharp from "sharp"

export const cartTargets = { issueKey: "SHOP-101", sessionId: "s-coord" }

export async function cartSubmission(): Promise<typeof SubmitRequest.Type> {
  const art = fileURLToPath(new URL("../../../../packages/test-kit/fixtures/prototype/media/picture-55.svg", import.meta.url))
  const ours = await sharp(art).png().toBuffer({ resolveWithObject: true })
  const second = await sharp(ours.data).extract({ left: 24, top: 110, width: 342, height: 74 })
    .png().toBuffer({ resolveWithObject: true })
  const picture = ({ data, info }: typeof ours) => ({
    src: `data:image/png;base64,${data.toString("base64")}`,
    width: info.width,
    height: info.height,
  })
  return {
    pageUrl: "https://shop.example/kosar",
    pageTitle: "Kosár",
    marks: [
      {
        picture: { ...picture(ours), x: 0.69, y: 0.275, w: 0.19, h: 0.07 },
        note: "A termék ára nehezen olvasható.",
      },
      {
        picture: { ...picture(second), x: 0, y: 0, w: 1, h: 1 },
        note: "",
      },
    ],
  }
}
