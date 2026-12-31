import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { queriesRoutes } from "@easter-review-desk/http-contract/queries/group"
import { expect, type Locator, type Page, type Route } from "@playwright/test"
import { withRelease } from "@easter-review-desk/browser-harness/browser/rendered"
import { catalogues, expectedDecision, expectSearchResult } from "./decision-language.ts"
import { expectScreen } from "./reads.ts"

type ChangeLanguage = (language: Language) => Promise<void>

export function paletteDialog(page: Page, language: Language) {
  return page.getByRole("dialog", { name: catalogues[language].navigation.search, exact: true })
}

export async function expectPaletteResult(page: Page, decision: Decision, language: Language, query?: string) {
  const palette = paletteDialog(page, language)
  const field = palette.getByPlaceholder(catalogues[language].navigation.palette.placeholder, { exact: true })
  if (query !== undefined) await field.fill(query)
  await expect(field).toHaveValue(query ?? decision.id)
  const { label } = expectedDecision(decision, language)
  const expected = `${decision.id} ${label} ${decision.reviewTitle}`
  await expect(palette.getByRole("option", { name: expected, exact: true })).toHaveText(expected)
  return field
}

export async function checkPalette(
  page: Page, decision: Decision, first: Language, second: Language, change: ChangeLanguage,
) {
  await page.keyboard.press("Control+k")
  for (const language of [first, second]) {
    if (language === second) await change(language)
    const field = await expectPaletteResult(page, decision, language, language === first ? decision.id : undefined)
    const { queries } = expectedDecision(decision, language)
    for (const query of queries) await expectPaletteResult(page, decision, language, query)
    await field.fill(decision.id)
  }
  await page.keyboard.press("Control+k")
  await expect(paletteDialog(page, second)).toBeHidden()
}

function logRegion(page: Page, language: Language) {
  return page.getByRole("region", { name: catalogues[language].navigation.decisions, exact: true })
}

function logField(page: Page, language: Language) {
  const name = catalogues[language].navigation.decision.search
  return logRegion(page, language).getByRole("searchbox", { name, exact: true })
}

function detailsButton(root: Locator, language: Language, id: string) {
  const name = catalogues[language].navigation.decision.details.replace("{{id}}", id)
  return root.getByRole("button", { name, exact: true })
}

async function expectLog(
  page: Page, decision: Decision, language: Language, query: string, matches: boolean,
) {
  const log = logRegion(page, language)
  await expect(logField(page, language)).toHaveValue(query)
  await expect(log.locator("[aria-busy]")).toHaveAttribute("aria-busy", "false")
  const rows = log.locator("tbody tr")
  await expect(rows).toHaveCount(matches ? 1 : 0)
  if (matches) {
    const { label, lines } = expectedDecision(decision, language)
    await expect(detailsButton(rows, language, decision.id)).toBeVisible()
    await expect(rows.getByRole("cell").nth(1)).toContainText(label)
    expect(await rows.getByRole("cell").last().textContent()).toBe(lines[0]?.split(/\r?\n/u, 1)[0] ?? "")
  } else {
    await expect(log.getByText(catalogues[language].navigation.decision.empty, { exact: true })).toBeVisible()
  }
}

function isSearch(url: URL, query: string) {
  return url.pathname === queriesRoutes.searchDecisions && url.searchParams.get("text") === query
}

async function expectRows(
  page: Page, decision: Decision, language: Language, query: string, matches: boolean, action: () => Promise<void>,
) {
  const [response] = await Promise.all([
    page.waitForResponse(response => isSearch(new URL(response.url()), query)),
    action(),
  ])
  await expectSearchResult(response, decision, language, matches)
  await expectLog(page, decision, language, query, matches)
}

// Only the new language matches this query. Release the older empty result after the row is visible.
async function switchDuringSearch(
  page: Page, decision: Decision, first: Language, second: Language, change: ChangeLanguage,
) {
  const query = expectedDecision(decision, second).label
  const held = Promise.withResolvers<Route>()
  await page.route(url => isSearch(url, query), route => { held.resolve(route) }, { times: 1 })
  await logField(page, first).fill(query)
  const route = await held.promise
  const previous = await route.fetch()
  try {
    await Promise.all([
      page.waitForEvent("requestfailed", request => request === route.request()),
      withRelease(async () => {
        await expectSearchResult(previous, decision, first, false)
        await expect(logRegion(page, first).locator("[aria-busy]")).toHaveAttribute("aria-busy", "true")
        await expectRows(page, decision, second, query, true, () => change(second))
      }, () => route.fulfill({ response: previous })),
    ])
  } finally {
    await previous.dispose()
  }
  await expectLog(page, decision, second, query, true)
}

export async function searchDecisionLog(
  page: Page, decision: Decision, language: Language, query: string, matches: boolean,
) {
  await expectRows(page, decision, language, query, matches, () => logField(page, language).fill(query))
}

export async function checkLog(
  page: Page, decision: Decision, first: Language, second: Language, change: ChangeLanguage,
) {
  const name = catalogues[first].navigation.decisions
  await page.getByRole("button", { name, exact: true }).click()
  await expectScreen(page, name)
  for (const language of [first, second]) {
    const field = logField(page, language)
    const search = (query: string, matches: boolean) =>
      searchDecisionLog(page, decision, language, query, matches)
    const { queries } = expectedDecision(decision, language)
    const other = expectedDecision(decision, language === first ? second : first)
    for (const query of other.queries) {
      if (!queries.includes(query)) await search(query, false)
    }
    for (const query of queries) await search(query, true)
    if (language === first) {
      if (decision.outcome === "rejected") {
        await switchDuringSearch(page, decision, first, second, change)
      } else {
        const current = await field.inputValue()
        await expectRows(page, decision, second, current, other.queries.includes(current), () => change(second))
      }
      await searchDecisionLog(page, decision, second, decision.id, true)
    }
  }
}

async function expectLines(rows: Locator, lines: string[]) {
  await expect(rows).toHaveText(lines)
  expect(await rows.allTextContents()).toStrictEqual(lines)
}

function detailSheet(page: Page, language: Language) {
  return page.getByRole("dialog", { name: catalogues[language].navigation.decision.title, exact: true })
}

function roundsName(language: Language) {
  return catalogues[language].review.rounds.replace("<part>{{total, number}}</part>", "1")
}

export async function openDecisionDetails(page: Page, decision: Decision, language: Language) {
  await detailsButton(logRegion(page, language), language, decision.id).click()
}

export async function expectDecisionDetails(page: Page, decision: Decision, language: Language) {
  const sheet = detailSheet(page, language)
  const notes = sheet.locator('[data-slot="scroll-area-viewport"] div:has(> [data-slot="badge"]) ~ p')
  const { label, lines } = expectedDecision(decision, language)
  await expect(sheet.getByText(label, { exact: true })).toBeVisible()
  await expectLines(notes, lines)
}

export async function openDecisionReview(page: Page, decision: Decision, language: Language) {
  const name = catalogues[language].navigation.decision.openItem
  await detailSheet(page, language).getByRole("button", { name, exact: true }).click()
  await expectScreen(page, decision.reviewTitle)
}

export async function expectDecisionPanel(page: Page, decision: Decision, language: Language) {
  const panel = page.getByRole("tabpanel", { name: catalogues[language].review.decision, exact: true }).getByRole("alert")
  const { label, lines } = expectedDecision(decision, language)
  await expect(panel.getByText(label, { exact: true })).toBeVisible()
  await expectLines(panel.locator("p"), lines)
}

export async function openDecisionRounds(page: Page, language: Language) {
  await page.getByRole("tab", { name: roundsName(language), exact: true }).click()
}

export async function expectDecisionRounds(page: Page, decision: Decision, language: Language) {
  const round = page.getByRole("tabpanel", { name: roundsName(language), exact: true })
  await expect(round.getByText(catalogues[language].review.decided, { exact: true })).toBeVisible()
  await expectLines(round.locator('[data-slot="badge"] ~ p'), expectedDecision(decision, language).lines)
}

export async function checkDetails(
  page: Page, decision: Decision, first: Language, second: Language, change: ChangeLanguage,
) {
  await openDecisionDetails(page, decision, first)
  for (const language of [first, second]) {
    if (language === second) await change(language)
    await expectDecisionDetails(page, decision, language)
  }
  await openDecisionReview(page, decision, second)
  for (const language of [second, first]) {
    if (language === first) await change(language)
    await expectDecisionPanel(page, decision, language)
  }
  await openDecisionRounds(page, first)
  for (const language of [first, second]) {
    if (language === second) await change(language)
    await expectDecisionRounds(page, decision, language)
  }
}
