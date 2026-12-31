import { scale } from "@easter-review-desk/test-fixtures/browser/extension-flows/config"
import { expect, type Page } from "@playwright/test"
import type { Rectangle } from "../review-flows/shared/compare.ts"

// The product's footer button at its exact bounds. An open dialog hides the sidebar from the accessibility tree.
export async function checkFooter(page: Page, box: Rectangle) {
  const name = "Értesítések engedélyezése"
  expect(await page.evaluate(() => Notification.permission)).toBe("default")
  const button = page.getByRole("button", { name, exact: true, includeHidden: true })
  await expect(button).toBeVisible()
  await expect(button).toHaveText(name)
  expect(await button.boundingBox()).toEqual({ x: box.x / scale, y: box.y / scale, width: box.width / scale, height: box.height / scale })
  return button
}
