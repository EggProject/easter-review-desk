import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { expect, type Page } from "@playwright/test"

export async function ready(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  await expect(page.getByLabel(translate("signIn.email"), { exact: true })).toBeVisible()
  await expect(page.getByLabel(translate("signIn.password"), { exact: true })).toHaveAttribute("type", "password")
}

export async function exercise(page: Page, language: Language) {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  const view = async (value: string) => {
    const url = new URL(page.url())
    url.searchParams.set("view", value)
    url.searchParams.set("client_id", "example")
    url.searchParams.set("redirect_uri", "https://example.test/complete")
    url.searchParams.set("scope", "openid offline_access")
    await page.goto(url.href)
    await expect(page.locator("#splash")).toHaveCount(0)
  }
  const button = (name: string) => page.getByRole("button", { name, exact: true })
  const email = page.getByLabel(translate("signIn.email"), { exact: true })
  await button(translate("signIn.submit")).click()
  await expect(email).toBeFocused()
  // A browser can fill the fields without dispatching input events.
  await email.evaluate(element => {
    if (element instanceof HTMLInputElement) element.value = "review@example.test"
  })
  await page.getByLabel(translate("signIn.password"), { exact: true }).evaluate(element => {
    if (element instanceof HTMLInputElement) element.value = "example"
  })
  await button(translate("signIn.submit")).click()
  await expect(page.getByRole("alert")).toHaveText(translate("signIn.invalid"))
  await page.reload()
  await email.fill("review@example.test")
  await page.getByLabel(translate("signIn.password"), { exact: true }).fill("example")
  await button(translate("signIn.submit")).click()
  await expect(page.getByRole("alert")).toHaveText(translate("signIn.invalid"))
  await view("consent")
  await expect(page.getByText(translate("consent.offline"), { exact: true })).toBeVisible()
  await button(translate("consent.reject")).click()
  await expect(page.getByRole("alert")).toHaveText(translate("consent.failed"))
  await view("error")
  await expect(button(translate("session.retry"))).toBeEnabled()
  await view("account")
  const open = button(translate("navigation.account.open"))
  const dialog = page.getByRole("dialog", { name: translate("navigation.account.title") })
  await open.click()
  await dialog.getByLabel(translate("navigation.account.keyName"), { exact: true }).fill("Example")
  await button(translate("navigation.account.create")).click()
  const created = dialog.getByLabel(translate("navigation.account.created"), { exact: true })
  await expect(created).toHaveValue("example-1")
  await button(translate("navigation.account.revoke")).click()
  await expect(button(translate("navigation.account.revoke"))).toHaveCount(0)
  await expect(created).toHaveCount(0)
  await button(translate("ui.close")).click()
  await expect(open).toBeFocused()
  await open.click()
  await expect(dialog).toBeVisible()
  await page.mouse.click(4, 4)
  await expect(dialog).toHaveCount(0)
  await expect(open).toBeFocused()
}
