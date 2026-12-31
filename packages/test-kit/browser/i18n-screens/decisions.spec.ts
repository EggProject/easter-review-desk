import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { expect, type Page } from "@playwright/test"
import { config } from "@easter-review-desk/browser-harness/config"
import { readDeskReviews } from "@easter-review-desk/test-fixtures/browser/app-routes/api"
import { prepareDecision } from "../app-routes/decision-cases.ts"
import { catalogues, expectedDecision } from "../app-routes/decision-language.ts"
import {
  expectDecisionDetails, expectDecisionPanel, expectDecisionRounds, expectPaletteResult,
  openDecisionDetails, openDecisionReview, openDecisionRounds, paletteDialog, searchDecisionLog,
} from "../app-routes/decision-views.ts"
import { deskTest } from "../app-routes/harness.ts"
import { expectScreen, openDeskPage } from "../app-routes/reads.ts"
import { expectLanguage, saveLanguage } from "../auth-flows/language.ts"
import { checkScreen, modes, type Mode } from "./check.ts"
import { fixtureTexts } from "./config.ts"
import { initial, prepareWeb } from "./web.ts"

const test = deskTest()

function labelQuery(decision: Decision, language: Language) {
  const { label, queries } = expectedDecision(decision, language)
  const query = decision.batch ? queries[0] : label.split(" ")[0]
  if (!query || !label.includes(query) || query === label) throw new Error("Expected a partial decision label")
  return query
}

async function inspectDecision(
  page: Page, settings: Page | undefined, decision: Decision, mode: Mode, name: string,
) {
  const start = initial(mode)
  const root = page.locator("html")
  const fixtures = fixtureTexts("browser/app-routes/decision-cases.ts", "browser/app-routes/fixtures.ts")
  const preview = decision.batch?.notes[0]?.text.split(/\r?\n/u, 1) ?? []
  async function change(language: Language) {
    if (!settings) return
    await saveLanguage(settings, language)
    await expect(root).toHaveAttribute("lang", language)
    await expect(root).toHaveAttribute("data-theme", config.pinnedTheme)
  }
  async function inspect(view: string, verify: (language: Language) => Promise<void>) {
    await verify(start)
    if (settings) {
      await change("en")
      await verify("en")
    }
    await checkScreen(page, `${name}-${view}`, mode, [decision.reviewId, decision.id, ...fixtures, ...preview])
    await change("hu")
  }

  const toast = page.locator('[data-slot="toast"]').filter({ hasText: decision.id })
  const receipt = toast.locator('[data-slot="toast-description"]')
  await receipt.hover()
  if (decision.batch) {
    await inspect("receipt", async language => {
      await expect(toast.locator('[data-slot="toast-title"]')).toHaveText(catalogues[language].feedback.decisionSaved)
      await expect(receipt).toHaveText(`${decision.id} · ${expectedDecision(decision, language).label}`)
    })
  }
  await toast.locator('[data-slot="toast-close"]').click()
  await expect(toast).toHaveCount(0)

  await page.keyboard.press("Control+k")
  await inspect("palette", async language => {
    await expectPaletteResult(page, decision, language, labelQuery(decision, language))
  })
  await page.keyboard.press("Control+k")
  await expect(paletteDialog(page, start)).toBeHidden()

  const log = catalogues[start].navigation.decisions
  await page.getByRole("button", { name: log, exact: true }).click()
  await expectScreen(page, log)
  await inspect("log", async language => {
    await searchDecisionLog(page, decision, language, labelQuery(decision, language), true)
    const row = page.getByRole("row").filter({ hasText: decision.id })
    await expect(row.getByRole("cell").nth(5)).toHaveText(catalogues[language].navigation.time.now)
  })
  if (decision.batch?.change) {
    await inspect("log-mark", async language => {
      const [, mark] = expectedDecision(decision, language).queries
      if (!mark) throw new Error("Expected a mark in a changed batch")
      await searchDecisionLog(page, decision, language, mark, true)
    })
  }

  // The ID keeps the selected row in the results while the open sheet changes language.
  await searchDecisionLog(page, decision, start, decision.id, true)
  await openDecisionDetails(page, decision, start)
  await inspect("details", language => expectDecisionDetails(page, decision, language))
  if (!decision.batch) return
  await openDecisionReview(page, decision, start)
  await inspect("panel", language => expectDecisionPanel(page, decision, language))
  await openDecisionRounds(page, start)
  await inspect("rounds", language => expectDecisionRounds(page, decision, language))
}

for (const mode of modes) {
  for (const scenario of ["rejected", 0, 1, 2] as const) {
    const name = scenario === "rejected" ? "decision-rejected" : `decision-batch-${String(scenario)}`
    test(`${name} in ${mode}`, async ({ page, deskUrl, request }) => {
      const language = initial(mode)
      const item = await prepareDecision(request, deskUrl, scenario)
      const [review] = await readDeskReviews(deskUrl)
      if (review?.id !== item.reviewId) throw new Error("Missing prepared review")
      await prepareWeb(page, deskUrl, mode, review.createdAt)
      // A second tab keeps the language control available while the dialog is modal.
      const settings = mode === "live" ? await page.context().newPage() : undefined
      try {
        if (settings) {
          await openDeskPage(settings, deskUrl)
          await expectLanguage(settings, language)
        }
        await openDeskPage(page, `${deskUrl}/?review=${encodeURIComponent(item.reviewId)}`)
        await expectLanguage(page, language)
        await expect(page.locator("html")).toHaveAttribute("data-theme", config.pinnedTheme)
        const loads: string[] = []
        page.on("load", () => { loads.push(page.url()) })
        const decision = await item.save(page, language)
        await inspectDecision(page, settings, decision, mode, name)
        expect(loads).toEqual([])
      } finally {
        await settings?.close()
      }
    })
  }
}
