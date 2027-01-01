import { checkControls, openControlWeb, withControlExtension } from "./shared-controls.ts"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import { queue } from "@easter-review-desk/test-fixtures/review-flows/shell-navigation/queue"
import { collect } from "@easter-review-desk/browser-harness/browser/i18n/collect"
import { postDecision, setClock, uploadReview } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { catalogues } from "../app-routes/decision-language.ts"
import { acceptOption, textItem } from "../app-routes/fixtures.ts"
import { deskTest } from "../app-routes/harness.ts"
import { openDeskPage } from "../app-routes/reads.ts"
import { expectLanguage } from "../auth-flows/language.ts"
import { checkSamples, formattedDate, unexpected } from "./check.ts"
import { fixtureTexts, settings } from "./config.ts"
import { prepareWeb } from "./web.ts"

const test = deskTest()
const number = (language: Language, value: number) => new Intl.NumberFormat(language).format(value)

async function datedDecision(url: string) {
  const days = settings.numbers.find(value => Number.isSafeInteger(value) && number("hu", value) !== number("en", value))
  if (!days) throw new Error("Missing a count with different grouping in Hungarian and English")
  const clock = new Date(queue.clock)
  clock.setUTCDate(clock.getUTCDate() - days)
  const at = clock.toISOString()
  const item = textItem({ title: acceptOption.label, question: acceptOption.description })
  const { reviewId } = await uploadReview(url, item.meta, item.files, at)
  const { id } = await postDecision(url, reviewId, { outcome: "rejected", note: acceptOption.description }, at)
  await setClock(url, queue.clock)
  return { id, reviewId, days }
}

async function expectFormats(page: Page, language: Language, id: string, days: number) {
  const { navigation: { time }, review } = catalogues[language]
  const row = page.getByRole("row").filter({ has: page.getByText(id, { exact: true }) })
  const cell = row.getByRole("cell").nth(5)
  const age = time.days_other.replace("{{count, number}}", number(language, days))
  await expect(cell).toHaveText(age)
  // toHaveText normalizes whitespace. Check the actual grouping character too.
  expect(await cell.textContent()).toBe(age)

  // Desk shows relative times. Use a separate control for a long date from
  // Chrome's clock and compare it with the fixture date formatted in Node.
  await page.evaluate(template => {
    const formatter = new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: "long", timeZone: "UTC" })
    const element = document.createElement("i18n-date")
    document.body.append(element)
    const time = document.createElement("time")
    time.textContent = template.replace("{{time}}", formatter.format(new Date()))
    element.attachShadow({ mode: "open" }).append(time)
  }, review.sent)
  const expected = review.sent.replace("{{time}}", formattedDate(language))
  expect(await page.locator("i18n-date time").textContent()).toBe(expected)
  const sample = { path: "document/html[1]/body[1]/i18n-date[1]/#shadow-root/time[1]/#text[1]", text: expected }
  const positive = await collect(page)
  expect(positive.current).toContainEqual(sample)
  expect(positive.history).toContainEqual(sample)
  return positive
}

for (const language of ["hu", "en"] as const) {
  test("exact Intl text and six rejected labels in " + language, async ({ page, deskUrl }) => {
    const { id, reviewId, days } = await datedDecision(deskUrl)
    const fixtures = [id, reviewId, ...fixtureTexts("browser/app-routes/fixtures.ts")]
    await prepareWeb(page, deskUrl, language, queue.clock)
    await openDeskPage(page, deskUrl + "/?screen=decisions")
    await expectLanguage(page, language)
    const positive = await expectFormats(page, language, id, days)
    await checkSamples("formats", language, positive, undefined, fixtures)

    const other = language === "en" ? "hu" : "en"
    const { navigation } = catalogues[language]
    const wrongAge = navigation.time.days_other.replace("{{count, number}}", number(other, days))
    const wrongNumber = { path: "document/html[1]/body[1]/i18n-number[1]/#text[1]", text: wrongAge }
    await page.evaluate(value => {
      const element = document.createElement("i18n-number")
      element.textContent = value
      document.body.append(element)
    }, wrongAge)
    const numbers = await collect(page)
    expect(unexpected(language, numbers.current, fixtures)).toEqual([wrongNumber])
    expect(unexpected(language, numbers.history, fixtures)).toEqual([wrongNumber])
    await page.locator("i18n-number").evaluate(node => { node.remove() })
    await collect(page)

    const attribute = "Uncatalogued accessible name"
    const labels = [
      "Hardcoded test caption",
      "web:review.sent",
      catalogues[other].signIn.invalid,
      catalogues[language].review.sent.replace("{{time}}", formattedDate(other)),
      navigation.decision.details.replace("{{id}}", "unknown fixture value"),
    ]
    await page.evaluate(({ attribute, labels }) => {
      const group = document.createElement("i18n-leaks")
      group.setAttribute("aria-label", attribute)
      for (const label of labels) {
        const element = document.createElement("span")
        element.textContent = label
        group.append(element)
      }
      document.body.append(group)
    }, { attribute, labels })

    const path = "document/html[1]/body[1]/i18n-leaks[1]"
    const expected = [
      { path: path + "/@aria-label", text: attribute },
      ...labels.map((text, index) => ({ path: path + "/span[" + String(index + 1) + "]/#text[1]", text })),
    ]
    const samples = await collect(page)
    expect(unexpected(language, samples.current, fixtures)).toEqual(expected)
    expect(unexpected(language, samples.history, fixtures)).toEqual(expected)
    await expect(checkSamples("leaks", language, samples, undefined, fixtures)).rejects.toThrow(language + "/leaks")
    expect(unexpected(language, (await collect(page)).history, fixtures)).toEqual([])
  })
}

test("reports the overwritten Hungarian attribute before the first English render", async ({ page, deskUrl }) => {
  const wrong = catalogues.hu.signIn.submit
  const correct = catalogues.en.signIn.submit
  await prepareWeb(page, deskUrl, "en", queue.clock)
  await page.addInitScript(({ wrong, correct }) => {
    // All init scripts have run at interactive, before the Desk module starts.
    document.addEventListener("readystatechange", () => {
      if (document.readyState !== "interactive" || !document.querySelector("#splash")) return
      if (document.querySelector("#root")?.firstChild) return
      const element = document.createElement("i18n-startup")
      document.body.append(element)
      element.setAttribute("aria-label", wrong)
      element.setAttribute("aria-label", correct)
      const media = document.createElement("video")
      media.hidden = true
      media.title = correct
      media.textContent = wrong
      element.append(media)
    }, { once: true })
  }, { wrong, correct })
  await openDeskPage(page, deskUrl)
  await expectLanguage(page, "en")
  await expect(page.locator("i18n-startup")).toHaveAttribute("aria-label", correct)
  const samples = await collect(page)
  const host = "document/html[1]/body[1]/i18n-startup[1]"
  const path = host + "/@aria-label"
  expect(samples.current).toContainEqual({ path, text: correct })
  expect(samples.current).toContainEqual({ path: host + "/video[1]/@title", text: correct })
  expect(samples.current).toContainEqual({ path: "document.title", text: await page.title() })
  expect(unexpected("en", samples.current)).toEqual([])
  expect(unexpected("en", samples.history)).toEqual([{ path, text: wrong }])
  await expect(checkSamples("startup", "en", samples, undefined)).rejects.toThrow("en/startup")
  expect(unexpected("en", (await collect(page)).history)).toEqual([])
})

for (const language of ["hu", "en"] as const) {
  for (const mode of ["light", "dark"] as const) {
    test("shared Effect UI controls on web in " + language + " " + mode, async ({ page }) => {
      await openControlWeb(page, language, mode)
      await checkControls(page, language, mode)
    })

    test("shared Effect UI controls in both extension pages in " + language + " " + mode, async () => {
      await withControlExtension(language, mode, async (page, url) => {
        await page.goto(url)
        await checkControls(page, language, mode)
      })
    })
  }
}
