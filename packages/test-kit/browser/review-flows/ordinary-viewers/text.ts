import { expect, type Page } from "@playwright/test"
import { jelolesSzoveg, szoveg } from "@easter-review-desk/test-fixtures/review-flows/ordinary-viewers/text"
import * as golden from "../../../goldens/review-flows/ordinary-viewers/text.ts"
import { flowScene, type Fault, type Fixtures } from "./scenes.ts"

/** The two labeled cards with their struck deletions and unmarked additions, read from the rendered page. */
async function diffFacts(page: Page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('[data-slot="card"]')]
    const style = (selector: string) => {
      const found = cards.flatMap((card) => [...card.querySelectorAll(selector)].map((node) => ({ node, card })))
      const styles = found.map(({ node }) => getComputedStyle(node))
      const distinct = (key: "textDecorationLine" | "textDecorationColor" | "textDecorationStyle" | "backgroundColor") =>
        [...new Set(styles.map((style) => style[key]))]
      return {
        count: found.length,
        inside: found.every(({ node, card }) => {
          const inner = node.getBoundingClientRect()
          const outer = card.getBoundingClientRect()
          return inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom
        }),
        line: distinct("textDecorationLine"),
        color: distinct("textDecorationColor"),
        decoration: distinct("textDecorationStyle"),
        background: distinct("backgroundColor"),
      }
    }
    return {
      titles: cards.map((card) => card.querySelector('[data-slot="card-title"]')?.textContent ?? ""),
      removed: style("del"),
      added: style("ins"),
    }
  })
}

/** Where the first card's sentence sits as a document selection, set the way a drag over it would. */
export async function selectSentence(page: Page, sentence: string) {
  await page.evaluate((sentence) => {
    const paragraph = document.querySelector('[data-slot="card"] p')
    if (!paragraph) throw new Error("Missing first card text")
    if (!paragraph.textContent.startsWith(sentence)) throw new Error("Missing sentence")
    const place = (offset: number): [Node, number] => {
      const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT)
      let seen = 0
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const length = node.textContent?.length ?? 0
        if (offset <= seen + length) return [node, offset - seen]
        seen += length
      }
      throw new Error("Offset beyond the text")
    }
    const [anchor, anchorOffset] = place(0)
    const [focus, focusOffset] = place(sentence.length)
    document.getSelection()?.setBaseAndExtent(anchor, anchorOffset, focus, focusOffset)
  }, sentence)
}

async function textReady(page: Page) {
  await expect(page.locator('[data-slot="card"] p')).toHaveCount(2)
  await expect(page.locator("del").first()).toBeVisible()
  await expect(page.locator("ins").first()).toBeVisible()
}

const diffFaults: readonly Fault[] = [
  {
    name: "a deletion that is not struck",
    apply: (page) => page.locator("del").last().evaluate((node) => { if (node instanceof HTMLElement) node.style.textDecorationLine = "none" }),
    restore: (page) => page.locator("del").last().evaluate((node) => { if (node instanceof HTMLElement) node.style.textDecorationLine = "" }),
  },
  {
    name: "an underlined addition",
    apply: (page) => page.locator("ins").last().evaluate((node) => { if (node instanceof HTMLElement) node.style.textDecorationLine = "underline" }),
    restore: (page) => page.locator("ins").last().evaluate((node) => { if (node instanceof HTMLElement) node.style.textDecorationLine = "" }),
  },
]

export async function szovegScene(fixtures: Fixtures) {
  await flowScene(fixtures, {
    filename: szoveg.filename, sample: szoveg.sample, sessions: golden.sessions, ready: textReady, act: () => Promise.resolve(),
    facts: diffFacts, expected: { titles: [...szoveg.titles], ...golden.diff }, faults: diffFaults,
  })
}

/** The action over the selection: its text, and whether it stands above and centered on the selected text. */
async function actionFacts(page: Page) {
  return page.evaluate(() => {
    const selection = document.getSelection()
    const box = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).getBoundingClientRect() : null
    const button = [...document.querySelectorAll("button")].find((node) => node.textContent.startsWith("Megjelölés"))
    const rect = button?.getBoundingClientRect()
    return {
      selected: selection?.toString() ?? "",
      text: button?.textContent ?? "",
      badges: button?.querySelectorAll('[data-slot="badge"]').length ?? -1,
      above: rect && box ? rect.bottom <= box.top : false,
      centered: rect && box ? rect.left + rect.width / 2 === box.left + box.width / 2 : false,
    }
  })
}

export async function jelolesSzovegScene(fixtures: Fixtures) {
  await flowScene(fixtures, {
    filename: jelolesSzoveg.filename, sample: jelolesSzoveg.sample, sessions: golden.sessions, ready: textReady,
    act: async (page) => {
      await selectSentence(page, jelolesSzoveg.sentence)
      await expect(page.getByRole("button", { name: /^Megjelölés/ })).toBeVisible()
    },
    facts: async (page) => ({ ...(await diffFacts(page)), action: await actionFacts(page) }),
    expected: {
      titles: [...szoveg.titles], ...golden.diff,
      action: { selected: jelolesSzoveg.sentence, text: jelolesSzoveg.action, badges: 0, above: true, centered: true },
    },
    faults: [
      {
        name: "the action one pixel to the right of the selection",
        apply: (page) => page.getByRole("button", { name: /^Megjelölés/ }).evaluate(node => { if (node instanceof HTMLElement) node.style.marginLeft = "1px" }),
        restore: (page) => page.getByRole("button", { name: /^Megjelölés/ }).evaluate(node => { if (node instanceof HTMLElement) node.style.marginLeft = "" }),
      },
      {
        name: "the action below the selection",
        apply: (page) => page.getByRole("button", { name: /^Megjelölés/ }).evaluate((node) => { if (node instanceof HTMLElement) node.style.marginTop = "80px" }),
        restore: (page) => page.getByRole("button", { name: /^Megjelölés/ }).evaluate((node) => { if (node instanceof HTMLElement) node.style.marginTop = "" }),
      },
      {
        name: "a numbered badge in the action",
        apply: (page) => page.getByRole("button", { name: /^Megjelölés/ }).evaluate((node) => {
          const badge = document.createElement("span")
          badge.setAttribute("data-slot", "badge")
          badge.textContent = "1"
          badge.id = "fault-badge"
          node.append(badge)
        }),
        restore: (page) => page.locator("#fault-badge").evaluate((node) => { node.remove() }),
      },
    ],
  })
}
