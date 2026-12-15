import { spawnSync } from "node:child_process"
import type { ServerResponse } from "node:http"
import { buffer } from "node:stream/consumers"
import { fileURLToPath } from "node:url"
import { expect, test } from "@playwright/test"
import { launchChromeWithExtension, type ChromeWithExtension } from "../../src/browser/extension-loader.ts"
import { startCountedServer, type CountedServer } from "./counted-server.ts"
import { readGolden } from "./golden.ts"
import { chooseTarget, configureDesk, markElement, startFixturePage, typeNote } from "./harness.ts"
import { readServiceInventory, readServiceSnapshot } from "./inventory.ts"
import { openPanel, type OpenedPanel } from "./panel.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { startDeskService, type DeskService } from "./service.ts"

const product = fileURLToPath(new URL("../../../../docs/extension/product/", import.meta.url))
const extension = fileURLToPath(new URL("../../../../docs/extension/product/.output/chrome-mv3/", import.meta.url))
const fixtures = fileURLToPath(new URL("../live-page-marks/", import.meta.url))

test.setTimeout(180000)

test.beforeAll(() => {
  const build = spawnSync("bun", ["run", "build"], { cwd: product, stdio: "inherit" })
  if (build.error) throw build.error
  expect(build.status, "extension build exit code").toBe(0)
})

test("keeps a page-supplied address in metadata and refuses redirects while unassigned send stays available", async () => {
  const golden = await readGolden()
  let decoy: CountedServer | undefined
  let desk: CountedServer | undefined
  let service: DeskService | undefined
  let loaded: ChromeWithExtension | undefined
  let opened: OpenedPanel | undefined
  try {
    decoy = await startCountedServer(fixtures)
    service = await startDeskService()
    const before = await readServiceInventory(service)
    const decoyUrl = decoy.url
    const serviceUrl = service.url
    let redirectSubmit = true
    let redirectEvents = true
    const streams: ServerResponse[] = []
    desk = await startCountedServer(fixtures, async (path, request, response) => {
      if ((path === "/api/events" && redirectEvents) || (path === "/api/submissions/" && redirectSubmit)) {
        request.resume()
        response.writeHead(307, { location: `${decoyUrl}${path}` }).end()
        return true
      }
      if (path === "/api/events") {
        response.writeHead(200, { "content-type": "text/event-stream" }).flushHeaders()
        streams.push(response)
        return true
      }
      if (path !== "/api/submissions/" || request.method !== "POST") return false
      const saved = await fetch(`${serviceUrl}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: new Uint8Array(await buffer(request)),
      })
      response.writeHead(saved.status, { "content-type": "application/json" }).end(await saved.text())
      return true
    })
    loaded = await launchChromeWithExtension(extension)
    await configureDesk(loaded.context, loaded.extensionId, desk.url)
    const { page, tabId } = await startFixturePage(loaded, desk)
    await page.evaluate((url) => {
      const current = new URL(location.href)
      current.searchParams.set("desk", url)
      history.replaceState(null, "", current)
    }, decoyUrl)
    expect(new URL(page.url()).searchParams.get("desk")).toBe(decoyUrl)
    opened = await openPanel(loaded.context, loaded.extensionId, tabId)
    const { panel } = opened
    await page.bringToFront()

    const visibleChoiceError = () => panel.evaluate(`(() => {
      const alert = document.querySelector('[data-choices-status="error"][role="alert"]')
      return alert?.checkVisibility() ? alert.textContent : null
    })()`)
    await expect.poll(visibleChoiceError).toBe("A Desk eseményfolyama nem érhető el.")
    expect(desk.requests).toContainEqual({ method: "GET", path: "/api/events" })
    expect(decoy.requests).toEqual([])
    for (const id of ["session-select", "issue-select"]) {
      expect(await panel.evaluate(`document.getElementById(${JSON.stringify(id)})?.textContent`)).toBe(golden.panel.unsetLabel)
    }

    await panel.clickText("Jelölés rajzolása")
    await markElement(page, panel, golden.page.markSelector, 1)
    await typeNote(panel, 0, golden.panel.note)
    await panel.clickText(golden.panel.submitLabel)
    await expect.poll(() => panel.evaluate(`document.querySelector('[data-submit-status="error"]')?.textContent`))
      .toBe("A szerver nem érhető el.")
    expect(desk.requests.filter(({ method }) => method === "POST")).toEqual([{ method: "POST", path: "/api/submissions/" }])
    expect(decoy.requests).toEqual([])
    expect(await readServiceInventory(service)).toEqual(before)
    expect(await panel.evaluate(`document.querySelectorAll('[data-submit-status="success"]').length`)).toBe(0)

    redirectSubmit = false
    await panel.clickText(golden.panel.submitLabel)
    await expect.poll(() => panel.evaluate(`document.querySelector('[data-submit-status="success"]')?.textContent`)).toBe("Beküldve")
    const submissions = (await readServiceSnapshot(serviceUrl)).submissions
    expect(submissions).toHaveLength(1)
    expect(submissions[0]).toMatchObject({ pageUrl: page.url(), marks: [{ note: golden.panel.note }] })
    expect(submissions[0]?.sessionId).toBeUndefined()
    expect(submissions[0]?.issueKey).toBeUndefined()
    expect(desk.requests.filter(({ method }) => method === "POST")).toEqual([
      { method: "POST", path: "/api/submissions/" }, { method: "POST", path: "/api/submissions/" },
    ])

    const { context } = loaded
    await test.step("reconnects after a failed fetch and an ended stream without reopening the panel", async () => {
      await seedAssignedSubmission(context, serviceUrl)
      redirectEvents = false
      await expect.poll(() => streams.length).toBe(1)
      expect(await visibleChoiceError()).toBe("A Desk eseményfolyama nem érhető el.")
      const firstStream = streams[0]
      if (!firstStream) throw new Error("Missing first retry stream")
      const snapshot = await readServiceSnapshot(serviceUrl)
      firstStream.write(`data: ${JSON.stringify({ kind: "snapshot", state: snapshot })}\n\n`)
      await expect.poll(visibleChoiceError).toBeNull()
      await chooseTarget(panel, golden.panel.sessionLabel, "s-coord")
      await chooseTarget(panel, golden.panel.issueLabel, "SHOP-101")

      firstStream.end()
      await expect.poll(visibleChoiceError).toBe("A Desk eseményfolyama megszakadt.")
      await expect.poll(() => streams.length).toBe(2)
      expect(await visibleChoiceError()).toBe("A Desk eseményfolyama megszakadt.")
      const secondStream = streams[1]
      if (!secondStream) throw new Error("Missing second retry stream")
      await seedAssignedSubmission(context, serviceUrl, { sessionId: "s-reconnected", issueKey: "Recovered task" })
      const updated = await readServiceSnapshot(serviceUrl)
      secondStream.write(`data: ${JSON.stringify({ kind: "snapshot", state: updated })}\n\n`)
      await expect.poll(visibleChoiceError).toBeNull()
      await chooseTarget(panel, golden.panel.sessionLabel, "s-reconnected")
      await chooseTarget(panel, golden.panel.issueLabel, "Recovered task")
    })
    expect(decoy.requests).toEqual([])
  } finally {
    const cleanup = await Promise.allSettled([opened?.close(), loaded?.close(), service?.stop(), desk?.close(), decoy?.close()])
    const failures = cleanup.filter((result) => result.status === "rejected")
    if (failures.length > 0) throw new AggregateError(failures.map((result): unknown => result.reason), "Cleanup failed")
  }
})
