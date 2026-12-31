import { authenticate } from "@easter-review-desk/browser-harness/browser/login"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { assignmentUrl } from "../submissions/assignment.ts"
import { startProductionDesk } from "./service.ts"
import { seedAssignedSubmission } from "./seed.ts"
import { readServiceInventory, readServiceSnapshot } from "./inventory.ts"
import { fileURLToPath } from "node:url"
import { startCountedServer } from "./counted-server.ts"
import { expect, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { contains, matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { fixtureAddress } from "@easter-review-desk/browser-harness/config"
import { suite } from "./config.ts"
import { chooseTarget, configureDesk, expectEmptyDraft, markElement, readMarks, typeNote } from "./harness.ts"
import { activate, pageShot, panelShot, withLivePanel } from "./headless.ts"

declare const chrome: {
  storage: {
    local: {
      QUOTA_BYTES: number
      get(key: string): Promise<Record<string, unknown>>
      getBytesInUse(): Promise<number>
      set(items: Record<string, string>): Promise<void>
      remove(key: string): Promise<void>
    }
  }
}

const addressLabel = "A Desk szerver címe"
const missingAddress = "Még nincs beállítva a Desk szerver címe"
const unavailable = "A Desk eseményfolyama nem érhető el."
const draw = "Jelölés rajzolása"

async function saveAddress(options: Page, address: string) {
  await options.getByLabel(addressLabel).fill(address)
  await expect(options.getByRole("status")).toBeEmpty()
  await options.getByRole("button", { name: "Mentés" }).click()
  await expect(options.getByRole("status")).toHaveText("Elmentve")
}

test("the open panel distinguishes a missing address from an unreachable Desk and loads sessions on save", async () => {
  await withLivePanel(async ({ loaded, panel, page, service }) => {
    const optionsUrl = `chrome-extension://${loaded.extensionId}/options.html`
    // Chrome can focus the tab used to open the panel instead of creating a new one.
    await loaded.context.pages().find(tab => tab.url() === optionsUrl)?.goto("about:blank")
    const error = () => panel.evaluate('document.querySelector("[data-choices-status=error]")?.innerText ?? ""')
    const missing = await rendered(panel, error, contains(missingAddress))
    expect(missing).toContain(missingAddress)
    expect(missing).toContain("Beállítások megnyitása")
    expect(missing).not.toContain(unavailable)
    await panelShot(panel, "02-missing")

    const [options] = await Promise.all([
      loaded.context.waitForEvent("page"),
      panel.clickText("Beállítások megnyitása"),
    ])
    await withRelease(async () => {
      await expect(options).toHaveURL(optionsUrl)
      await expect(options).toHaveTitle("Beállítások • Review Desk")
      expect(await panel.evaluate("document.title")).toBe("Jelölések • Review Desk")
      // Fetch blocks port zero, independent of which loopback ports other tests use.
      await saveAddress(options, `${fixtureAddress}:0`)
      expect(await rendered(panel, error, matches(unavailable))).toBe(unavailable)
      await saveAddress(options, service.url)
      expect(await rendered(panel, error, matches(""))).toBe("")
      await activate(panel, page)
      await chooseTarget(panel, "Munkamenet", "s-w27")
      expect(await error()).toBe("")
      await panelShot(panel, "01-address")
    }, () => options.close())
  })
})

test("options reject invalid addresses, recover from full Chrome storage and keep the saved address", async () => {
  await withLivePanel(async ({ loaded, service }) => {
    const options = await loaded.context.newPage()
    await withRelease(async () => {
      await options.goto(`chrome-extension://${loaded.extensionId}/options.html`)
      await expect(options.getByRole("heading", { name: "Kapcsolat a Review Deskkel" })).toBeVisible()
      await expect(options.getByText("Add meg a szerver címét", { exact: false })).toBeVisible()
      const address = options.getByLabel(addressLabel)
      const save = options.getByRole("button", { name: "Mentés" })
      await expect(address).toHaveAttribute("placeholder", "https://desk.example.com")
      await expect(address).toHaveValue("")
      const lines = await options.getByText(addressLabel, { exact: true }).evaluate(async label => {
        await document.fonts.ready
        const range = document.createRange()
        range.selectNodeContents(label)
        return new Set([...range.getClientRects()].map(rect => rect.top)).size
      })
      expect(lines).toBe(1)

      const stored = () => options.evaluate(() => chrome.storage.local.get("deskServerUrl"))
      await address.fill(service.url)
      const filler = "test-storage-quota"
      await withRelease(async () => {
        await options.evaluate(async key => {
          const storage = chrome.storage.local
          const remaining = storage.QUOTA_BYTES - await storage.getBytesInUse()
          await storage.set({ [key]: "x".repeat(remaining - key.length - JSON.stringify("").length) })
        }, filler)
        await save.click()
        await expect(options.getByRole("alert")).toHaveText("Nem sikerült menteni a beállításokat.")
        await expect(address).toHaveValue(service.url)
        expect(await stored()).toEqual({})
      }, () => options.evaluate(key => chrome.storage.local.remove(key), filler))

      await save.click()
      await expect(options.getByRole("status")).toHaveText("Elmentve")
      await expect(options.getByRole("alert")).toHaveCount(0)
      expect(await stored()).toEqual({ deskServerUrl: service.url })
      await pageShot(options, "04-options")
      for (const invalid of ["", "ftp://example.org", "abc"]) {
        await address.fill(invalid)
        await expect(address).toHaveAttribute("aria-invalid", "false")
        await save.click()
        const message = invalid ? "Adj meg érvényes HTTP- vagy HTTPS-címet." : "Add meg a Desk szerver címét."
        await expect(options.getByRole("alert")).toHaveText(message)
        await expect(address).toHaveAttribute("aria-invalid", "true")
        await expect(address).toHaveAccessibleDescription(message)
        expect(await stored()).toEqual({ deskServerUrl: service.url })
      }
    }, () => options.close())
  })
})

test("the panel reloads a pre-install tab for marking and explains why Chrome pages cannot be marked", async () => {
  await withLivePanel(async ({ panel, stale, page }) => {
    await activate(panel, stale)
    const layer = stale.locator("desk-marks-layer")
    await expect(layer).toHaveCount(0)
    const help = () => panel.evaluate('document.querySelector("#drawing-help")?.innerText ?? ""')
    const button = () => panel.evaluate(`(() => {
      const target = document.querySelector("button[aria-pressed]")
      return {
        name: target?.getAttribute("aria-label") ?? target?.innerText.trim(),
        pressed: target?.getAttribute("aria-pressed"),
        disabled: target?.disabled,
        description: target?.getAttribute("aria-describedby"),
      }
    })()`)
    await panel.clickText(draw)
    const prompt = "Töltsd újra az oldalt a jelöléshez"
    expect(await rendered(panel, help, contains(prompt))).toContain("Oldal újratöltése")
    expect(await button()).toEqual({ name: draw, pressed: "false", disabled: false, description: "drawing-help" })
    await panelShot(panel, "03-stale")
    await Promise.all([
      stale.waitForEvent("framenavigated", frame => frame === stale.mainFrame()),
      panel.clickText("Oldal újratöltése"),
    ])
    await expect(layer).toHaveCount(1)
    await expect(stale.locator("body")).toHaveAttribute("data-loaded", "yes")
    expect(await rendered(panel, help, matches(""))).toBe("")
    await panel.clickText(draw)
    await markElement(stale, panel, "#cart-count", 1)
    expect(await readMarks(panel)).toMatchObject([{ kind: "element", image: true }])
    await expect(stale.locator("body")).not.toHaveAttribute("data-cart-clicks")

    async function expectRestrictedPage() {
      const restricted = "Ezen az oldalon a Chrome nem engedi a jelölést."
      expect(await rendered(panel, help, matches(restricted))).toBe(restricted)
      expect(await button()).toEqual({ name: draw, pressed: "false", disabled: true, description: "drawing-help" })
      await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    }

    // Chrome omits the protected URL. No activation event can refresh the panel here.
    const address = stale.url()
    await stale.goto("chrome://extensions/")
    await expectRestrictedPage()
    await stale.goto(address)
    await activate(panel, stale)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    expect(await button()).toMatchObject({ pressed: "false", disabled: false })

    await page.goto("chrome://extensions/")
    await page.bringToFront()
    await expectRestrictedPage()
  })
})

test("the draft stays local if the connection changes before posting", async () => {
  await withLivePanel(async ({ loaded, panel, page, service }) => {
    await configureDesk(loaded.context, loaded.extensionId, service.url)
    await activate(panel, page)
    await chooseTarget(panel, "Munkamenet", "s-w27")
    await chooseTarget(panel, "Issue", "kosár árfelirat javítása")
    await panel.clickText(draw)
    await markElement(page, panel, "#cart-count", 1)
    await typeNote(panel, 0, "A korábbi címhez tartozik.")
    const draft = await readMarks(panel)
    const destination = await startCountedServer(fileURLToPath(new URL("../live-page-marks/", import.meta.url)), undefined, suite.decoyPort)
    await withRelease(async () => {
      // Hold only the submission's first address lookup. The connection observer
      // must be free to read the new address through Chrome's real storage.
      await panel.evaluate(`(() => {
        const storage = chrome.storage.local
        const original = storage.get
        const started = Promise.withResolvers()
        const resume = Promise.withResolvers()
        globalThis.readStarted = started.promise
        globalThis.finishRead = () => { storage.get = original; resume.resolve() }
        storage.get = async function (...args) {
          storage.get = original
          started.resolve(args[0])
          await resume.promise
          return original.apply(storage, args)
        }
      })()`)
      await withRelease(async () => {
        await panel.clickText("Beküldés")
        expect(await panel.evaluate("globalThis.readStarted")).toBe("deskServerUrl")
        await panel.evaluate(`chrome.storage.local.set({deskServerUrl: ${JSON.stringify(destination.url)}})`)
        await rendered(panel, () => panel.evaluate('document.querySelector("#session-select")?.textContent'), matches("Nincs megadva"))
        expect(await panel.evaluate('document.querySelector("#issue-select")?.textContent')).toBe("Nincs megadva")
      }, () => panel.evaluate("globalThis.finishRead()"))
      await rendered(panel, () => panel.evaluate('document.querySelector("button[data-slot=submit]")?.disabled'), matches(false))
      expect(destination.requests.filter(request => request.method === "POST")).toEqual([])
      expect(await readMarks(panel)).toEqual(draft)
      expect(await panel.evaluate('document.querySelector("[data-submit-status=error]")?.textContent'))
        .toBe("Megváltozott a Desk kapcsolata. Ellenőrizd a címzettet, majd küldd be újra.")
    }, () => destination.close())
  })
})

test("keeps the marked draft when a selected issue vanishes and submits only after the user picks a valid issue", async ({ page: desk }) => {
  const service = await startProductionDesk()
  await withRelease(async () => {
    await authenticate(desk.context(), service.url)
    await desk.goto(service.url)
    const seeded = await seedAssignedSubmission(desk.context(), service.url, undefined, service.sample)
    await desk.getByRole("button", { name: "Fiók" }).click()
    await desk.getByLabel("Kulcs neve").fill("Chrome")
    await desk.getByRole("button", { name: "Kulcs létrehozása" }).click()
    const key = await desk.getByLabel("Új API-kulcs").inputValue()
    expect(key.length).toBeGreaterThan(0)
    await withLivePanel(async ({ loaded, panel, page, stale }) => {
      await configureDesk(loaded.context, loaded.extensionId, service.url, key)
      await activate(panel, page)
      await chooseTarget(panel, "Munkamenet", "s-w27")
      await chooseTarget(panel, "Issue", "SHOP-101")
      await panel.clickText(draw)
      await markElement(page, panel, "#cart-count", 1)
      await typeNote(panel, 0, "A kosár tartalma.")
      const draft = await readMarks(panel)
      const selected = () => panel.evaluate(
        '[...document.querySelectorAll("#session-select,#issue-select")].map(item => item.textContent)',
      )
      const reassign = async (issueKey: string) => {
        const response = await desk.context().request.patch(assignmentUrl(service.url, seeded.id), {
          data: { issueKey, sessionId: "s-coord" },
        })
        expect(response.status()).toBe(200)
      }
      const issue = () => panel.evaluate(`(() => {
        const field = document.getElementById("issue-select")
        const error = document.getElementById(field.getAttribute("aria-describedby"))
        return { invalid: field.ariaInvalid, label: field.textContent, error: error?.textContent ?? null }
      })()`)
      const missing = {
        invalid: "true", label: "SHOP-101", error: "Ez a cél már nem érhető el. Válassz másikat, vagy töröld a kiválasztást.",
      }
      const original = { invalid: null, label: "SHOP-101", error: null }
      expect(await issue()).toEqual(original)
      await reassign("SHOP-102")
      expect(await rendered(panel, issue, matches(missing))).toEqual(missing)
      const before = await readServiceInventory(service)
      await panel.enableNetwork()
      const send = async () => {
        const response = panel.waitForResponse(`${submissionsRoutes.submit}/`)
        await panel.clickText("Beküldés")
        return response
      }
      const refused = await send()
      expect(await refused.readTargets()).toStrictEqual({ sessionId: "s-w27", issueKey: "SHOP-101" })
      expect(refused.status).toBe(403)
      expect(refused.body).toBe("")
      const failure = () => panel.evaluate('document.querySelector("[data-submit-status=error]")?.textContent ?? ""')
      expect(await rendered(panel, failure, contains("HTTP 403"))).toContain("HTTP 403")
      expect(await readServiceInventory(service)).toEqual(before)
      expect(await readMarks(panel)).toEqual(draft)
      expect(await issue()).toEqual(missing)

      // An unavailable label is private to the draft that still references it.
      const options = '[data-slot="select-content"][data-open] [role="option"]'
      const labels = () => panel.evaluate(`[...document.querySelectorAll(${JSON.stringify(options)})].map(item => item.textContent.trim())`)
      await activate(panel, stale)
      await panel.clickSelector("#issue-select")
      expect(await rendered(panel, labels, contains("SHOP-102"))).not.toContain("SHOP-101")
      await panel.clickSelector(options)
      await activate(panel, page)
      await reassign("SHOP-101")
      expect(await rendered(panel, issue, matches(original))).toEqual(original)

      await reassign("SHOP-102")
      expect(await rendered(panel, issue, matches(missing))).toEqual(missing)
      await panel.clickSelector("#issue-select")
      expect(await rendered(panel, labels, contains("SHOP-102"))).toContain("SHOP-101")
      expect(await panel.evaluate(`document.querySelector('${options}[aria-disabled="true"]')?.textContent`)).toBe("SHOP-101")
      await panel.clickSelector(options)
      expect(await rendered(panel, selected, matches(["s-w27", "Nincs megadva"]))).toEqual(["s-w27", "Nincs megadva"])
      await chooseTarget(panel, "Issue", "SHOP-102")
      const accepted = await send()
      expect(accepted.status).toBe(200)
      expect(await accepted.readTargets()).toStrictEqual({ sessionId: "s-w27", issueKey: "SHOP-102" })
      const saved = await readServiceSnapshot(service.url)
      expect(saved.submissions).toHaveLength(2)
      expect(saved.submissions.find(item => item.id !== seeded.id)).toMatchObject({
        issueKey: "SHOP-102", sessionId: "s-w27", marks: [{ note: "A kosár tartalma." }],
      })
    })
  }, () => service.stop())
})
