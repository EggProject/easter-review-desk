import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test, type Page } from "@playwright/test"
import { member, meta } from "../../test/docs/examples.ts"
import { saveDecisionThroughPanel } from "../app-routes/reads.ts"
import { bundle, decisionRow, digest, history, maskHost, readBack, shot } from "./evidence.ts"
import { probes, regular } from "./profiles.ts"
import { desk, deskPort, handoff, htmlPort, withDeployment, type Deployment } from "./service.ts"
import { note, submit } from "./stdio.ts"

async function mark(page: Page, url: string, output: string) {
  await page.bringToFront()
  const responses = page.context()
  const frameResponse = page.waitForResponse(response => response.url() === url && response.request().isNavigationRequest())
  await page.reload()
  const framed = await frameResponse
  expect(framed.frame().parentFrame()).toBe(page.mainFrame())
  expect(framed.headers()["content-security-policy"]).toBe("sandbox allow-scripts")
  const iframe = page.locator("iframe").first()
  await page.getByRole("button", { name: "390 px" }).click()
  await expect(iframe).toHaveCSS("width", "390px")
  await page.getByRole("button", { name: "Illesztés" }).click()
  await expect.poll(() => iframe.evaluate(el => el.clientWidth)).toBeGreaterThan(390)
  await expect(iframe).toHaveAttribute("src", url)
  const frame = iframe.contentFrame()
  const target = frame.getByText("Fizetés")
  await expect(target).toBeVisible()
  const tabResponse = responses.waitForEvent("response", response => response.url() === url && response.request().isNavigationRequest())
  const opened = page.context().waitForEvent("page")
  await page.getByRole("button", { name: /megnyitása új fülön/ }).click()
  const tab = await opened
  await tab.waitForURL(url)
  const documentResponse = await tabResponse
  expect(documentResponse.frame()).toBe(tab.mainFrame())
  expect(documentResponse.headers()["content-security-policy"]).toBe("sandbox allow-scripts")
  await expect(tab.getByText("Fizetés")).toBeVisible()
  await tab.close()
  await page.bringToFront()
  await page.getByRole("button", { name: "Jelölés rajzolása" }).click()
  await expect.poll(() => frame.locator("html").evaluate(el => el.style.touchAction)).toBe("none")
  await maskHost(page)
  await target.click()
  const message = "A fizetés gomb látható."
  await page.getByRole("textbox", { name: "Mit látsz itt?" }).fill(message)
  await page.getByRole("button", { name: "Mentés", exact: true }).click()
  const item = page.getByRole("listitem").filter({ hasText: message })
  const picture = item.getByRole("button", { name: /jelölés képe/ })
  await expect(picture).toBeVisible()
  await page.reload()
  await picture.click()
  const image = page.getByRole("dialog").getByRole("img", { name: "A megjelölt HTML-oldal" })
  await expect(image).toBeVisible()
  await image.evaluate((img: HTMLImageElement) => img.decode())
  await shot(page, output, "html")
  await page.keyboard.press("Escape")
}

async function exercise(folder: string, deployment: Deployment) {
  const { output, chromeFlag } = deployment
  const context = await regular(folder, chromeFlag)
  try {
    if (chromeFlag) {
      const fixture = await context.newPage()
      await fixture.setContent('<iframe srcdoc="<input value=desk.test><p title=desk.test>desk.test</p>"></iframe>')
      const frame = fixture.frameLocator("iframe")
      await expect(frame.locator("p")).toHaveText("desk.test")
      const child = await frame.locator("html").evaluateHandle(() => document)
      await maskHost(fixture)
      expect(await child.evaluate(original => original === document)).toBe(true)
      await expect(frame.locator("input")).toHaveValue("<a gép tailnet neve>")
      await expect(frame.locator("p")).toHaveAttribute("title", "<a gép tailnet neve>")
      await expect(frame.locator("p")).toHaveText("<a gép tailnet neve>")
      await fixture.close()
    }
    const inbox = await context.newPage()
    const observer = await context.newPage()
    await inbox.goto(desk)
    await expect(inbox.locator('section[aria-label="Várakozók"]')).toBeVisible()
    await history(observer)
    const documents = await Promise.all([inbox, observer].map(page => page.evaluateHandle(() => document)))
    const saved = await submit(folder, deployment, async (review, url) => {
      const row = inbox.locator("#inbox-row-" + review.id)
      await expect(row).toContainText(meta.title)
      await shot(inbox, output, "access")
      const page = await context.newPage()
      try {
        await page.goto(url)
        const checks = []
        const independent = "http://independent.test/"
        await context.route(independent, route => route.fulfill({ contentType: "text/html", body: "<p>Independent</p>" }))
        for (const active of [inbox, page]) {
          checks.push(...await probes(active, bundle(review), independent, active === inbox ? "inbox" : "review"))
        }
        expect(checks).toHaveLength(6)
        for (const finish of checks) await finish()
        await mark(page, bundle(review), output)
        console.log("Frame, tab and reopened mark verified", member)
        const decision = await saveDecisionThroughPanel(page, { note, button: "Elfogadom" })
        expect(decision).toMatchObject({ reviewId: review.id, outcome: "accepted", note })
        await expect(row).toHaveCount(0)
        await decisionRow(observer, decision.id)
        for (const handle of documents) expect(await handle.evaluate(original => original === document)).toBe(true)
        await readBack(review, decision.id)
        return decision.id
      } finally {
        await page.close()
      }
    })
    console.log("MCP exited, checking HTTPS endpoints")
    await readBack(saved, saved.decisionId)
    await inbox.close()
    await observer.close()
    await deployment.restart({ ...saved, member, digest })
    await readBack(saved, saved.decisionId)
    const fresh = await context.newPage()
    await history(fresh)
    await (await decisionRow(fresh, saved.decisionId)).click()
    const panel = fresh.getByRole("dialog", { name: "Döntés részletei" })
    for (const value of [saved.decisionId, meta.title, note]) await expect(panel).toContainText(value)
    await shot(fresh, output, "persisted")
  } finally {
    await context.close()
  }
}

test("tailnet access preserves one HTML decision across a service restart", async () => {
  const remote = process.env.RD_HOST !== undefined
  if (remote) console.log(`https://<a gép tailnet neve>:${deskPort} https://<a gép tailnet neve>:${htmlPort}`)
  test.setTimeout(120000 + (remote ? handoff : 0))
  const folder = await mkdtemp(join(tmpdir(), "tailnet-"))
  try {
    await withDeployment(folder, deployment => exercise(folder, deployment))
  } catch (error) {
    if (remote) throw new Error(`Remote check failed for <a gép tailnet neve> on ${deskPort} or ${htmlPort}`)
    throw error
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 3 })
  }
})
