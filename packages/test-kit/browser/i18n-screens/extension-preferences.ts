import { createReader } from "../../../../scripts/browser/accounts.mts"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { preferencesPath } from "@easter-review-desk/http-contract/preferences/preferences"
import { expect, type Page, type Worker } from "@playwright/test"
import settings from "@easter-review-desk/i18n/config.json" with { type: "json" }
import english from "@easter-review-desk/translation-catalogues/locales/en/extension.json" with { type: "json" }
import hungarian from "@easter-review-desk/translation-catalogues/locales/hu/extension.json" with { type: "json" }
import type { ChromeWithExtension } from "@easter-review-desk/browser-harness/browser/extension-loader"
import { observe } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { userWithKey } from "@easter-review-desk/browser-harness/browser/preferences"
import { matches, rendered, withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { saveLanguage } from "../auth-flows/language.ts"
import { connect, panelUrl } from "../extension-flows/preferences-fixture.ts"
import type { Panel } from "../live-page-submit/panel.ts"
import type { DeskService } from "../live-page-submit/service.ts"
import { checkScreen, type Mode } from "./check.ts"
import type { ReadPreferences } from "./extension-chrome.ts"

declare const chrome: {
  i18n: { getUILanguage(): string }
  storage: {
    local: {
      get(key: string): Promise<Record<string, unknown>>
      set(items: Record<string, string>): Promise<void>
    }
    onChanged: {
      addListener(listener: StorageListener): void
      removeListener(listener: StorageListener): void
    }
  }
}

type StorageListener = (changes: Record<string, { newValue?: unknown }>, area: string) => void

export const labels = { hu: hungarian, en: english }

export async function assertBrowser(page: Page, browser: Language, locale: string) {
  const language = await page.evaluate(() => ({
    browser: chrome.i18n.getUILanguage(), locale: navigator.language,
  }))
  expect(new Intl.Locale(language.browser).language).toBe(browser)
  expect(language.locale).toBe(locale)
}

async function expectPage(page: Page, language: Language, title: string) {
  await expect(page.locator("html")).toHaveAttribute("lang", language)
  await expect(page).toHaveTitle(title)
}

export async function expectExtension(options: Page, panel: Panel, language: Language) {
  const { title } = labels[language]
  await expectPage(options, language, title.options)
  await expect(options.getByLabel(labels[language].options.key, { exact: true })).toBeVisible()
  const read = () => panel.evaluate("({ lang: document.documentElement.lang, title: document.title })")
  const expected = { lang: language, title: title.sidePanel }
  expect(await rendered(panel, read, matches(expected))).toEqual(expected)
  const draw = () => panel.evaluate(`(document.querySelector("button[aria-pressed]")?.textContent ?? "").trim()`)
  const text = labels[language].panel.draw
  expect(await rendered(panel, draw, matches(text))).toBe(text)
}

export async function prepareUser(desk: Page, service: DeskService, language: Language) {
  const { key } = await userWithKey(desk, service, createReader)
  const response = await desk.request.patch(service.url + preferencesPath, { data: { language } })
  expect(response.status()).toBe(200)
  expect(await response.json()).toStrictEqual({ theme: null, mode: null, language })
  return key
}

function storedLanguage(options: Page) {
  return options.evaluate(async key => (await chrome.storage.local.get(key))[key], settings.storageKey)
}

export async function openOptions(loaded: ChromeWithExtension) {
  const page = await loaded.context.newPage()
  await observe(page)
  await page.goto(`chrome-extension://${loaded.extensionId}/options.html`)
  return page
}

// A fresh profile has no language. Only the cached cases carry the previous server choice.
export async function checkDisconnected(
  loaded: ChromeWithExtension, worker: Worker, origin: string, cached: Language | undefined,
) {
  if (cached) await worker.evaluate(({ key, value }) => chrome.storage.local.set({ [key]: value }),
    { key: settings.storageKey, value: cached })
  const language = cached ?? "hu"
  const { title, error, options: form } = labels[language]
  const options = await openOptions(loaded)
  const panel = await loaded.context.newPage()
  await withRelease(async () => {
    await observe(panel)
    await panel.goto(panelUrl(loaded))
    await expect(options.getByLabel(form.address, { exact: true })).toHaveValue("")
    await expect(panel.getByText(error.missingDeskAddress, { exact: true })).toBeVisible()
    for (const [page, expected] of [[panel, title.sidePanel], [options, title.options]] as const) {
      await expectPage(page, language, expected)
    }
    expect(await storedLanguage(options)).toBe(cached)
    await options.getByLabel(form.address).fill(origin)
    await options.getByRole("button", { name: form.save, exact: true }).click()
    await expect(options.getByRole("status")).toHaveText(labels.hu.options.saved)
    await expect(options.locator("html")).toHaveAttribute("lang", "hu")
  }, () => Promise.all([panel.close(), options.close()]))
  // Saving the address is an identity change. Simulate the last successful read before reopening.
  if (cached) await worker.evaluate(({ key, value }) => chrome.storage.local.set({ [key]: value }),
    { key: settings.storageKey, value: cached })
  const reopened = await openOptions(loaded)
  const missingKey = await loaded.context.newPage()
  await withRelease(async () => {
    await missingKey.goto(panelUrl(loaded))
    await expect(reopened.getByLabel(form.key, { exact: true })).toHaveValue("")
    await expect(missingKey.getByText(error.unauthorized, { exact: true })).toBeVisible()
    await expectPage(reopened, language, title.options)
    await expectPage(missingKey, language, title.sidePanel)
    expect(await storedLanguage(reopened)).toBe(cached)
  }, () => Promise.all([missingKey.close(), reopened.close()]))
}

export async function connectAccount(page: Page, origin: string, key: string, current: Language, next: Language) {
  const { options } = labels[current]
  const [response] = await Promise.all([
    page.waitForResponse(reply => reply.url() === origin + preferencesPath &&
      reply.request().method() === "GET" && reply.request().headers()["x-api-key"] === key),
    current === "hu" && next === "hu" ? connect(page, origin, key) : (async () => {
      await page.getByLabel(options.address, { exact: true }).fill(origin)
      await page.getByLabel(options.key, { exact: true }).fill(key)
      await page.getByRole("button", { name: options.save, exact: true }).click()
    })(),
  ])
  expect(response.status()).toBe(200)
  await expectPage(page, next, labels[next].title.options)
  await expect(page.getByRole("status")).toHaveText(labels[next].options.saved)
  return response
}

export async function changeLanguage(desk: Page, panel: Panel, options: Page, language: Language, readPreferences: ReadPreferences) {
  const watcher = await options.evaluateHandle(key => {
    const changed = Promise.withResolvers<unknown>()
    const listener: StorageListener = (changes, area) => {
      if (area === "local" && key in changes) changed.resolve(changes[key]?.newValue)
    }
    chrome.storage.onChanged.addListener(listener)
    return { result: changed.promise, close: () => { chrome.storage.onChanged.removeListener(listener) } }
  }, settings.storageKey)
  await withRelease(async () => {
    const [response, value] = await Promise.all([
      readPreferences(),
      watcher.evaluate(watch => watch.result),
      saveLanguage(desk, language),
    ])
    expect(response.status).toBe(200)
    expect(JSON.parse(response.body)).toStrictEqual({ theme: null, mode: null, language })
    expect(value).toBe(language)
    expect(await storedLanguage(options)).toBe(language)
    await expectExtension(options, panel, language)
  }, () => withRelease(() => watcher.evaluate(watch => { watch.close() }), () => watcher.dispose()))
}

export async function replaceAccount(options: Page, panel: Panel, second: Page, service: DeskService, readPreferences: ReadPreferences) {
  const { key } = await userWithKey(second, service, createReader)
  const [read, saved] = await Promise.all([
    readPreferences(),
    connectAccount(options, service.url, key, "en", "hu"),
  ])
  const empty = { theme: null, mode: null, language: null }
  expect(await saved.json()).toStrictEqual(empty)
  expect(read.status).toBe(200)
  expect(JSON.parse(read.body)).toStrictEqual(empty)
  await expectExtension(options, panel, "hu")
  expect(await storedLanguage(options)).toBeUndefined()
}

export type Inspect = (run: (language: Language) => Promise<void>) => Promise<void>

export async function checkOptions(
  page: Page, language: Language, mode: Mode, suffix: string, origin: string, key: string, inspect: Inspect,
) {
  const { options } = labels[language]
  const address = page.getByLabel(options.address, { exact: true })
  const credential = page.getByLabel(options.key, { exact: true })
  await expect(address).toHaveValue(origin)
  await expect(credential).toHaveValue(key)
  await expect(credential).toHaveAttribute("type", "password")
  await address.fill("")
  await expect(credential).toHaveValue("")
  await expect(address).toBeFocused()
  await inspect(async active => {
    await expect(page.getByLabel(labels[active].options.address, { exact: true })).toBeFocused()
    await checkScreen(page, "beallitasok" + suffix, mode)
  })
  await address.fill(origin)
  await credential.fill(key)
  const save = page.getByRole("button", { name: options.save, exact: true })
  await save.click()
  await expect(page.getByRole("status")).toHaveText(options.saved)
  await save.hover()
  await inspect(async active => {
    await expect(page.getByRole("status")).toHaveText(labels[active].options.saved)
    await checkScreen(page, "beallitasok-kulccsal" + suffix, mode)
  })
}
