import { expect, type Page } from "@playwright/test"
import { Schema } from "effect"

const reviewIdentity = Schema.decodeUnknownSync(Schema.Struct({ reviewId: Schema.String }))
const submissionIdentity = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String }))

export async function picture(page: Page): Promise<string> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas")
    canvas.width = 32
    canvas.height = 24
    return canvas.toDataURL()
  })
}

export async function sendReview(page: Page, url: string, meta: typeof copy | typeof batch, src?: string) {
  const image = src === undefined ? undefined : {
    name: "proof.png", mimeType: "image/png", buffer: Buffer.from(src.split(",")[1] ?? "", "base64"),
  }
  const response = await page.request.post(`${url}/api/reviews/`, {
    headers: { "x-review-desk": "1" },
    multipart: { meta: JSON.stringify(meta), ...(image === undefined ? {} : { file: image }) },
  })
  expect(response.status(), await response.text()).toBe(200)
  return reviewIdentity(await response.json()).reviewId
}

const item = {
  issueKey: "DESK", page: "Checkout", question: "Is checkout clear?", tags: [],
}
export const copy = {
  ...item, sessionId: "copy-session", title: "Payment copy", kind: "text",
  before: { label: "Before", text: "Next" },
  after: { label: "After", text: "Continue to payment" },
}
export const batch = {
  ...item, sessionId: "picture-session", title: "Checkout pictures", kind: "batch",
  frames: [{ id: "checkout", page: "Checkout", image: { path: "proof.png", width: 32, commit: "sample" } }],
}

export async function sendSubmission(page: Page, url: string, src: string) {
  const payload = {
    pageUrl: `${url}/checkout`,
    pageTitle: "Checkout",
    marks: [{ note: "Checkout preview", picture: { src, width: 32, height: 24, x: 0, y: 0, w: 1, h: 1 } }],
  }
  const response = await page.request.post(`${url}/api/submissions/`, { data: payload })
  expect(response.status(), await response.text()).toBe(200)
  return submissionIdentity(await response.json()).id
}
