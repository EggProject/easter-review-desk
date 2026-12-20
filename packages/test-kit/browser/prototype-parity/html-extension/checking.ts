import { scale } from "../config.ts"
import { expect, type Page } from "@playwright/test"
import type { Rectangle } from "../shared/compare.ts"
import type { DialogRead, ScreenRead } from "./cards.ts"
import { sessions } from "../../../goldens/prototype-parity/html-extension/scenes.ts"

export type Substitutions = Readonly<Record<string, string>>

// OA2 and run90: the product shows the session ID for a session name and the issue key without its separate title.
export function substitutions(issues: readonly { readonly key: string; readonly title: string }[]): Substitutions {
  return Object.fromEntries([
    ...Object.entries(sessions).map(([id, name]): [string, string] => [name, id]),
    ...issues.flatMap(({ key, title }): [string, string][] => [[`${key} · ${title}`, key], [`${key} ${title}`, key]]),
  ])
}

export const productText = (map: Substitutions, text: string) => map[text] ?? text

// The checking prototype: the same substitutions in its badges and sidebar entries, nothing else.
export async function reflow(page: Page, map: Substitutions) {
  await page.evaluate((map) => {
    for (const element of document.querySelectorAll('[data-slot="badge"], [data-sidebar="menu-button"] > span')) {
      const text = map[element.textContent]
      if (text !== undefined) element.textContent = text
    }
  }, map)
}

export function productScreen(map: Substitutions, read: ScreenRead): ScreenRead {
  return {
    ...read,
    groups: read.groups.map((group) => ({
      ...group,
      cards: group.cards.map((card) => ({ ...card, badges: card.badges.map((badge) => productText(map, badge)) })),
    })),
  }
}

export function productDialog(map: Substitutions, read: DialogRead | null): DialogRead | null {
  return read && { ...read, session: productText(map, read.session), issue: productText(map, read.issue) }
}

// An open dialog hides the sidebar from the accessibility tree.
export async function checkFooter(page: Page, side: "reference" | "result", box: Rectangle) {
  const name = side === "reference" ? "Új tétel érkezése (demó)" : "Értesítések engedélyezése"
  if (side === "result") expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const button = page.getByRole("button", { name, exact: true, includeHidden: true })
  await expect(button).toBeVisible()
  await expect(button).toHaveText(name)
  expect(await button.boundingBox()).toEqual({ x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale })
  return button
}
