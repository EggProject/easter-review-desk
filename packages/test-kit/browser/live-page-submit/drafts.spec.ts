import { expect, type Page } from "@playwright/test"
import { test } from "@easter-review-desk/browser-harness/browser/pinned-theme"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { markLayer } from "../live-page-marks/harness.ts"
import { configureDesk, dragArea, expectEmptyDraft, markElement, readMarks, typeNote } from "./harness.ts"
import { activate, panelShot, withLivePanel } from "./headless.ts"
import { readServiceSnapshot } from "./inventory.ts"
import type { Panel } from "./panel.ts"
import { withRecordedTab } from "./recorded-tab.ts"

const first = "A számláló lelóg."
const last = "A gomb túl keskeny."

// The content script redraws a closed shadow root independently of React.
async function expectBadges(page: Page, expected: string[]) {
  const session = await page.context().newCDPSession(page)
  return withRelease(async () => {
    const { nodeId } = await markLayer(session)
    const { object } = await session.send("DOM.resolveNode", { nodeId })
    const objectId = object.objectId
    if (!objectId) throw new Error("Missing live mark layer")
    const { result } = await session.send("Runtime.callFunctionOn", {
      objectId,
      arguments: [{ value: expected.length }],
      functionDeclaration: `function(count) {
        return new Promise(resolve => {
          const check = () => {
            const badges = [...this.querySelectorAll("div > span")]
            if (badges.length !== count) return
            observer.disconnect()
            resolve(badges.map(badge => badge.textContent))
          }
          const observer = new MutationObserver(check)
          observer.observe(this, { childList: true, subtree: true })
          check()
        })
      }`,
      awaitPromise: true,
      returnByValue: true,
    })
    expect(result.value).toEqual(expected)
    const layer = await markLayer(session)
    return layer.children?.filter(box => box.children?.[0]?.localName === "span").map(box => box.attributes)
  }, () => session.detach())
}

async function expectFooter(panel: Panel) {
  expect(await panel.evaluate(`(() => {
    const button = document.querySelector("footer button[data-slot=submit]")
    const viewport = document.querySelector("[data-slot=scroll-area-viewport]")
    const box = button.getBoundingClientRect()
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
    return {
      enabled: !button.disabled,
      visible: box.top >= 0 && box.bottom <= innerHeight && button.contains(hit),
      separate: viewport.getBoundingClientRect().bottom <= box.top,
      scrollable: viewport.scrollHeight > viewport.clientHeight,
      fixed: [0, viewport.scrollHeight].every(offset => {
        viewport.scrollTop = offset
        return button.getBoundingClientRect().top === box.top
      }),
    }
  })()`)).toEqual({ enabled: true, visible: true, separate: true, scrollable: true, fixed: true })
}

async function submit(panel: Panel, url: string) {
  // Subscribe before clicking so even a local response in the same frame cannot hide the busy state.
  await panel.evaluate(`void (globalThis.submitting = new Promise(resolve => {
    const button = document.querySelector("button[data-slot=submit]")
    const observer = new MutationObserver(() => {
      if (!button.querySelector("[data-slot=spinner]")) return
      observer.disconnect()
      resolve({ disabled: button.disabled, text: button.textContent })
    })
    observer.observe(button, { attributes: true, childList: true, subtree: true })
  }))`)
  await panel.clickText("Beküldés")
  expect(await panel.evaluate("globalThis.submitting")).toEqual({ disabled: true, text: "Beküldés…" })
  await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
  expect(await panel.evaluate(`(() => {
    const alert = document.querySelector('[data-submit-status="success"]')
    return {
      title: alert.querySelector('[data-slot="alert-title"]').textContent,
      icon: !!alert.querySelector("svg"),
      text: alert.querySelector("a").textContent,
      href: alert.querySelector("a").href
    }
  })()`)).toEqual({ title: "Beküldve", icon: true, text: "Megnyitás a Deskben", href: url + "/?screen=submissions" })
}

test("the panel keeps the submit action visible, removes one mark and restores only this tab's draft", async () => {
  await withLivePanel(async ({ loaded, panel, page, stale, service, worker }) => {
    await configureDesk(loaded.context, loaded.extensionId, service.url)
    await activate(panel, page)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    expect(await panel.evaluate("document.querySelector('main kbd')?.textContent")).toBe("Esc")
    expect(await panel.evaluate("document.querySelector('label[for=issue-select]')?.textContent")).toBe("Feladat")
    expect(await panel.evaluate("document.querySelector('footer #submit-reason')?.textContent"))
      .toBe("A beküldéshez adj hozzá legalább egy jelölést.")

    await withRecordedTab(page, worker, async () => {
      await panel.clickText("Jelölés rajzolása")
      const cart = [
        ["#cart-count", first], ["#apple", "Az alma ára hibás."], ["#checkout", last],
      ] as const
      for (const [index, [selector, note]] of cart.entries()) {
        await markElement(page, panel, selector, index + 1)
        await typeNote(panel, index, note)
      }
    })
    await expectBadges(page, ["1", "2", "3"])
    await expectFooter(panel)
    await panelShot(panel, "05-submit")
    const original = await readMarks(panel)
    const remaining = [original[0], original[2]]
    await panel.clickSelector('[aria-label="Az 2. jelölés törlése"]')
    await rendered(panel, async () => (await readMarks(panel)).length, matches(2))
    expect(await readMarks(panel)).toEqual(remaining)
    expect(await panel.evaluate(`[...document.querySelectorAll("[data-slot=mark]")].map(card => [
      card.querySelector("h2").textContent, card.querySelector("img").alt,
      card.querySelector("[id^=color-]").getAttribute("aria-label")
    ])`)).toEqual([1, 2].map(n => [String(n) + ". jelölés", "Az " + String(n) + ". jelölés képe", "Az " + String(n) + ". jelölés színe"]))
    await expectBadges(page, ["1", "2"])
    await panelShot(panel, "06-remove")
    await activate(panel, stale)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    await activate(panel, page)
    await panel.evaluate("Promise.all([...document.images].map(image => image.decode()))")
    expect(await readMarks(panel)).toEqual(remaining)
    await expectBadges(page, ["1", "2"])
    await panelShot(panel, "07-draft")
    await submit(panel, service.url)
    await expectBadges(page, [])
    const { submissions } = await readServiceSnapshot(service.url)
    expect(submissions.filter(item => item.pageUrl === page.url()).map(item => item.marks.map(mark => mark.note)))
      .toEqual([[first, last]])
    await panelShot(panel, "08-feedback")

    await panel.clickText("Jelölés rajzolása")
    await markElement(page, panel, "#apple", 1)
    await typeNote(panel, 0, "Csak a bezárt fülhöz tartozik.")
    const address = page.url()
    await page.close()
    await activate(panel, stale)
    const reopened = await loaded.context.newPage()
    await reopened.goto(address)
    await activate(panel, reopened)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
  })
})

for (const protocol of ["http", "https"]) {
  test(`a ${protocol} cart supports distinct marks after reload`, async () => {
    await withLivePanel(async ({ page, panel }) => {
      // Chrome treats loopback as trustworthy. Serve the same local cart through a reserved test origin.
      const cart = new URL(page.url()).origin
      const origin = `${protocol}://fixture.invalid`
      await page.route(`${origin}/**`, async route => {
        const path = new URL(route.request().url()).pathname
        await route.fulfill({ response: await page.request.get(cart + path) })
      })
      await page.goto(`${origin}/index.html`)
      await page.reload()
      await activate(panel, page)
      expect(await page.evaluate(() => window.isSecureContext)).toBe(protocol === "https")
      await expect(page.locator("desk-marks-layer")).toHaveCount(1)
      await panel.clickText("Jelölés rajzolása")
      await markElement(page, panel, "#cart-count", 1)
      await markElement(page, panel, "#checkout", 2)
      const marks = await readMarks(panel)
      expect(marks.map(mark => mark.image)).toEqual([true, true])
      expect(new Set(marks.map(mark => mark.id)).size).toBe(2)
      await expectBadges(page, ["1", "2"])
      await expect(page.locator("body")).not.toHaveAttribute("data-cart-clicks")
    })
  })
}

test("returning from the back-forward cache clears abandoned marks and releases page input", async () => {
  await withLivePanel(async ({ page, panel }) => {
    await panel.clickText("Jelölés rajzolása")
    await markElement(page, panel, "#cart-count", 1)
    await expectBadges(page, ["1"])
    await page.evaluate(() => {
      window.addEventListener("pageshow", event => {
        document.body.dataset.restored = String(event.persisted)
      }, { once: true })
    })
    await page.goto(new URL("?different", page.url()).href)
    await activate(panel, page)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    await page.goBack({ waitUntil: "commit" })
    await expect(page.locator("body")).toHaveAttribute("data-restored", "true")
    await activate(panel, page)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    expect(await page.evaluate(() => document.documentElement.style.touchAction)).toBe("")
    await expectBadges(page, [])
    await page.locator("#cart-count").click()
    await expect(page.locator("body")).toHaveAttribute("data-cart-clicks", "1")
  }, { restoreHistory: true })
})

test("same-address reload keeps element and area geometry, colour and numbering in sync with the cards", async () => {
  await withLivePanel(async ({ page, panel, worker }) => {
    await withRecordedTab(page, worker, async () => {
      await panel.clickText("Jelölés rajzolása")
      await markElement(page, panel, "#cart-count", 1)
      await typeNote(panel, 0, first)
      await panel.clickSelector('[aria-label="Az 1. jelölés színe"]')
      await panel.clickSelector('[role="option"]:has(.bg-mark-red)')
      await dragArea(page, panel, "#apple", 2)
      await typeNote(panel, 1, "A terület hibás.")
      const original = await readMarks(panel)
      const boxes = await expectBadges(page, ["1", "2"])
      expect(boxes).toHaveLength(2)

      await page.reload()
      await activate(panel, page)
      await expect(page.locator("desk-marks-layer")).toHaveCount(1)
      expect(await expectBadges(page, ["1", "2"])).toEqual(boxes)
      expect(await readMarks(panel)).toEqual(original)
      await rendered(panel, () => panel.evaluate('document.querySelector("button[aria-pressed]")?.ariaPressed'), matches("false"))
      await panel.clickText("Jelölés rajzolása")
      await markElement(page, panel, "#checkout", 3)
      await typeNote(panel, 2, last)
      await expectBadges(page, ["1", "2", "3"])
      await panel.clickSelector('[aria-label="Az 2. jelölés törlése"]')
      await expectBadges(page, ["1", "2"])
      expect((await readMarks(panel)).map(item => item.note)).toEqual([first, last])
    })
  })
})

test("two tabs on the same URL keep separate live pictures, marks and notes", async () => {
  await withLivePanel(async ({ loaded, page, panel, service }) => {
    await configureDesk(loaded.context, loaded.extensionId, service.url)
    await activate(panel, page)
    await panel.clickText("Jelölés rajzolása")
    await markElement(page, panel, "#cart-count", 1)
    await typeNote(panel, 0, first)
    await expectBadges(page, ["1"])
    const original = await readMarks(panel)
    expect(original).toMatchObject([{ note: first, image: true }])
    const other = await loaded.context.newPage()
    await other.goto(page.url())
    await activate(panel, other)
    await expectEmptyDraft(panel, "Nincs megadva", "Beküldés")
    await other.locator("#checkout").evaluate(button => { button.textContent = "Fizetés most" })
    await panel.clickText("Jelölés rajzolása")
    await markElement(other, panel, "#checkout", 1)
    await typeNote(panel, 0, last)
    await expectBadges(other, ["1"])
    const second = await readMarks(panel)
    expect(second).toMatchObject([{ note: last, image: true }])
    expect(original[0]?.id).not.toBe(second[0]?.id)
    expect(original[0]?.src === second[0]?.src).toBe(false)
    for (const [tab, marks] of [[page, original], [other, second]] as const) {
      await activate(panel, tab)
      await expectBadges(tab, ["1"])
      expect(await readMarks(panel)).toEqual(marks)
    }
    await other.close()
    await activate(panel, page)
    expect(await readMarks(panel)).toEqual(original)
    await expectBadges(page, ["1"])
  })
})
