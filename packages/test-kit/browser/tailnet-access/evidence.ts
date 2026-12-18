import { createHash } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, request, type Page } from "@playwright/test"
import { html, member, meta } from "../../test/docs/examples.ts"
import { clickMenuLabel } from "../app-routes/reads.ts"
import { desk, host, isolated } from "./service.ts"
import { note, type Review } from "./stdio.ts"

export const digest = createHash("sha256").update(html).digest("hex")
export const bundle = ({ id, round }: Review) => isolated + "/html/" + id + "/" + String(round) + "/" + member

export async function maskHost(page: Page) {
  for (const frame of page.frames()) {
    await frame.evaluate(async host => {
      await document.fonts.ready
      const pattern = new RegExp(host.replaceAll(".", "[.]"), "gi")
      const mask = (value: string) => value.replace(pattern, "<a gép tailnet neve>")
      const text = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      while (text.nextNode()) {
        const node = text.currentNode
        if (node.nodeValue?.toLowerCase().includes(host)) node.nodeValue = mask(node.nodeValue)
      }
      for (const element of document.body.querySelectorAll("*")) {
        if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
          if (element.value.toLowerCase().includes(host)) element.value = mask(element.value)
        }
        for (const attribute of element.attributes) {
          if (["src", "srcdoc", "srcset", "href", "data"].includes(attribute.name)) {
            for (const pseudo of ["::before", "::after"]) {
              if (getComputedStyle(element, pseudo).content.toLowerCase().includes(host)) throw new Error("Visible URL")
            }
            continue
          }
          if (attribute.value.toLowerCase().includes(host)) attribute.value = mask(attribute.value)
        }
      }
      if (document.body.innerText.toLowerCase().includes(host)) throw new Error("Unmasked hostname")
    }, host)
  }
}

export async function shot(page: Page, output: string, name: "access" | "html" | "persisted") {
  await maskHost(page)
  expect(await page.evaluate(() => [innerWidth, innerHeight])).toEqual([1400, 1300])
  const png = await page.screenshot({ scale: "css", animations: "disabled" })
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1400, 1300])
  expect(png.includes(host)).toBe(false)
  await writeFile(join(output, "tailnet-" + name + ".png"), png, { mode: 0o600 })
}

export async function history(page: Page) {
  await page.goto(desk)
  await clickMenuLabel(page, "Döntések")
  await expect(page.locator('section[aria-label="Döntések"]')).toBeVisible()
}

export async function decisionRow(page: Page, id: string) {
  const button = page.getByRole("button", { name: id + " részletei", exact: true })
  const row = page.getByRole("row").filter({ has: button })
  for (const text of [meta.title, "Elfogadva", note]) await expect(row).toContainText(text)
  return button
}

export async function readBack(review: Review, decisionId: string) {
  const api = await request.newContext({ ignoreHTTPSErrors: process.env.RD_HOST === undefined })
  try {
    const get = async (url: string) => {
      const response = await api.get(url, { maxRedirects: 0 })
      expect(response.status()).toBe(200)
      return response
    }
    expect(await (await get(desk)).text()).toContain("<title>Review Desk</title>")
    const snapshot = await get(desk + "/api/reviews/" + review.id)
    expect(await snapshot.json()).toMatchObject({
      id: review.id, kind: "html", rounds: [{ n: review.round }],
      decision: { id: decisionId, reviewId: review.id, outcome: "accepted", note },
    })
    const response = await get(bundle(review))
    expect(response.headers()["content-security-policy"]).toMatch(/\bsandbox\b/)
    const returned = createHash("sha256").update(await response.body()).digest("hex")
    expect(returned).toBe(digest)
    console.log("Desk, snapshot and member HTTP 200", { review, decisionId, digest, returned })
  } finally {
    await api.dispose()
  }
}
