import { mkdir, writeFile } from "node:fs/promises"
import { expect, type Page } from "@playwright/test"
import webSettings from "@easter-review-desk/review-state/config.json" with { type: "json" }
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { classifier } from "@easter-review-desk/browser-harness/browser/i18n/classify"
import { collect, type Sample } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { catalogues } from "../app-routes/decision-language.ts"
import commonEn from "@easter-review-desk/translation-catalogues/locales/en/common.json" with { type: "json" }
import commonHu from "@easter-review-desk/translation-catalogues/locales/hu/common.json" with { type: "json" }
import extensionEn from "@easter-review-desk/translation-catalogues/locales/en/extension.json" with { type: "json" }
import extensionHu from "@easter-review-desk/translation-catalogues/locales/hu/extension.json" with { type: "json" }
import config from "@easter-review-desk/i18n/config.json" with { type: "json" }
import { type Fixture, settings } from "./config.ts"

export const modes = ["hu", "en", "live"] as const
export type Mode = typeof modes[number]
export const activeLanguage = (mode: Mode) => mode === "hu" ? "hu" : "en"

interface Messages { readonly [key: string]: string | Messages }

function values(messages: Messages): string[] {
  return Object.values(messages).flatMap(message => typeof message === "string" ? [message] : values(message))
}

const labels = {
  hu: values({ web: catalogues.hu, common: commonHu, extension: extensionHu }),
  en: values({ web: catalogues.en, common: commonEn, extension: extensionEn }),
}

export function formattedDate(language: "hu" | "en") {
  return new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(new Date(queue.clock))
}

export function unexpected(mode: Mode, samples: readonly Sample[], fixtures: readonly Fixture[] = [], neutralOnly = false) {
  const language = activeLanguage(mode)
  const number = new Intl.NumberFormat(language)
  const formatted = neutralOnly ? [] : [formattedDate(language), ...settings.numbers.map(value => number.format(value))]
  const checks = new Map<Sample["field"], ReturnType<typeof classifier>>()
  function valid(text: string, field: Sample["field"]) {
    let check = checks.get(field)
    if (!check) {
      check = classifier({
        messages: neutralOnly ? [] : labels[language],
        fixtures: neutralOnly ? [] : fixtures.flatMap(value =>
          typeof value === "string" ? [value] : value.field === field ? [value.text] : []),
        patterns: config.runtimePatterns,
        formatted,
      })
      checks.set(field, check)
    }
    return check(text)
  }
  // Sonner appends its configured keyboard shortcut to the translated region name.
  const region = catalogues[language].ui.notifications + " " + webSettings.keys.notifications
  return samples.filter(({ text, path, field }) =>
    !valid(text, field) && (neutralOnly || !path.endsWith("/@aria-label") || text !== region))
}

const evidence = new URL("../../../../docs/evidence/issue-527/", import.meta.url)

export async function checkSamples(
  name: string, mode: Mode, samples: { current: Sample[], history: Sample[] },
  image: Buffer | undefined, fixtures: readonly Fixture[] = [], neutralOnly = false,
) {
  const { current, history } = samples
  const screen = mode + "/" + name
  expect(current.length, screen).toBeGreaterThan(0)
  // The live page has already displayed Hungarian before switching to English.
  const source = mode === "live" ? current : [...current, ...history]
  const failures = unexpected(mode, source, fixtures, neutralOnly)
  const unique = new Map(failures.map(item => [item.path + "\n" + item.text, item]))
  expect([...unique.values()], screen).toEqual([])
  console.log("i18n-screen", screen, current.length, history.length)
  if (image && mode !== "live") {
    await mkdir(new URL(mode + "/", evidence), { recursive: true })
    await writeFile(new URL(screen + ".png", evidence), image)
  }
}

export async function checkScreen(page: Page, name: string, mode: Mode, fixtures: readonly Fixture[] = []) {
  await expect(page.locator("html")).toHaveAttribute("lang", activeLanguage(mode))
  await expect(page.locator("#splash")).toHaveCount(0)
  await page.evaluate(() => document.fonts.ready)
  const image = mode === "live" ? undefined : await page.screenshot({ animations: "disabled", caret: "hide" })
  await checkSamples(name, mode, await collect(page), image, fixtures)
}
