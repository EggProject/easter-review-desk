import { rendered } from "@easter-review-desk/browser-harness/browser/rendered"
import { flows } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { expect, type Locator, type Page } from "@playwright/test"

export interface Scrolls {
  readonly top: number
  readonly lower: number
}

export interface Operation {
  readonly before: Scrolls
  readonly after: Scrolls
}

// The innermost viewport that holds the item: the outer ones hold the inner ones too.
export const panels = (page: Page, note: string) => {
  const inner = page.locator('[data-slot="scroll-area-viewport"]').filter({ hasNot: page.locator('[data-slot="scroll-area-viewport"]') })
  return {
    top: inner.filter({ has: page.getByRole("tab", { name: "Döntés" }) }),
    lower: inner.filter({ has: page.getByText(note, { exact: true }) }),
  }
}

type Panels = ReturnType<typeof panels>

export async function readScrolls({ top, lower }: Panels): Promise<Scrolls> {
  return { top: await top.evaluate((view) => view.scrollTop), lower: await lower.evaluate((view) => view.scrollTop) }
}

export function scrollProblems({ before, after }: Operation, target: keyof Scrolls) {
  const other = target === "top" ? "lower" : "top"
  return [
    ...(after[target] > before[target] ? [] : [`${target} scrollTop stayed ${String(after[target])}`]),
    ...(after[other] === before[other] ? [] : [`${other} scrollTop moved ${String(before[other])} to ${String(after[other])}`]),
  ]
}

async function wheel(page: Page, view: Locator, done: () => Promise<boolean>) {
  const box = await view.boundingBox()
  if (!box) throw new Error("Missing scroll panel")
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  for (let step = 0; step < flows.wheel.steps && !(await done()); step++) {
    const { top, bottom } = await view.evaluate((element) => ({
      top: element.scrollTop, bottom: element.scrollHeight - element.clientHeight,
    }))
    if (top >= bottom) return
    const target = Math.min(top + flows.wheel.deltaY, bottom)
    await page.mouse.wheel(0, flows.wheel.deltaY)
    expect(await rendered(view, () => view.evaluate((element) => element.scrollTop), value => value >= target)).toBeGreaterThanOrEqual(target)
  }
}

// The sample list is shorter than its panel, so it would never scroll: the real splitter, dragged, leaves it less room than its rows.
export async function squeezeLower(page: Page, found: Panels, overflow: number) {
  const { client, content } = await found.lower.evaluate((view) => ({
    client: view.clientHeight, content: view.firstElementChild?.getBoundingClientRect().height ?? 0,
  }))
  const handle = page.getByRole("separator", { name: "A döntési panel és a jelölések listájának méretezése" })
  const box = await handle.boundingBox()
  if (!box) throw new Error("Missing marks splitter")
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + client - content + overflow, { steps: flows.steps.scroll })
  await page.mouse.up()
  expect(await rendered(found.lower, async () => found.lower.evaluate(({ clientHeight, scrollHeight }) => scrollHeight - clientHeight), value => value > 0)).toBeGreaterThan(0)
}

export async function scrollToDecision(page: Page, found: Panels, decide: Locator): Promise<Operation> {
  const reachable = async () => {
    const [view, button] = [await found.top.boundingBox(), await decide.boundingBox()]
    return !!view && !!button && button.y >= view.y && button.y + button.height <= view.y + view.height
  }
  const before = await readScrolls(found)
  await wheel(page, found.top, reachable)
  expect(await reachable(), "decision buttons visible").toBe(true)
  return { before, after: await readScrolls(found) }
}

export async function scrollList(page: Page, found: Panels): Promise<Operation> {
  const before = await readScrolls(found)
  await wheel(page, found.lower, async () => (await readScrolls(found)).lower >= before.lower + flows.wheel.deltaY)
  return { before, after: await readScrolls(found) }
}
