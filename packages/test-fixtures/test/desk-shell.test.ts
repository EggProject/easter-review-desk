import { expect, it } from "@effect/vitest"
import { Schema } from "effect"
import { AppHeaderProps } from "@easter-review-desk/ui-app-header/app-header"
import { AppSidebarProps } from "@easter-review-desk/ui-app-sidebar/app-sidebar"
import { CommandPaletteProps } from "@easter-review-desk/ui-command-palette/command-palette"
import { KeyboardHelpProps } from "@easter-review-desk/ui-keyboard-help/keyboard-help"
import { keyboardHelp, searchPalette } from "../src/browser/desk-dialogs.ts"
import { deskState, navigation } from "../src/browser/desk-navigation.ts"
import { reviewExampleIssueKey } from "../src/browser/review-decisions.ts"

const images = { logo: "logo.svg", inverseLogo: "inverse.svg", mark: "mark.svg" }

it.each(["hu", "en"] as const)("connects the desk navigation, help and filtered palette in %s", async language => {
  const { header, sidebar, screens, translate } = await navigation(language, images)
  const state = deskState("inbox")
  const bar = sidebar("inbox", reviewExampleIssueKey, "dark", false)
  expect(Schema.is(AppSidebarProps)(bar)).toBe(true)
  expect(bar.navigation.inbox.active).toBe(true)
  expect(bar.navigation.decisions.active).toBe(false)
  expect(bar.navigation.submissions.badge).toBe("1")
  expect(bar.issues.issues.find(issue => issue.key === reviewExampleIssueKey)?.active).toBe(true)
  expect(bar.themeSwitcher.language).toBe(language)
  const next = header("decisions")
  expect(Schema.is(AppHeaderProps)(next)).toBe(true)
  expect(next.labels.decisions).toBe(screens.decisions)
  const help = keyboardHelp(translate, true)
  expect(Schema.is(KeyboardHelpProps)(help)).toBe(true)
  expect(help.shortcuts.find(item => item.keys === "⏎")?.accessibleKeys).toBe(translate("key.enter"))
  const waiting = searchPalette(translate, state, true, "  ")
  expect(Schema.is(CommandPaletteProps)(waiting)).toBe(true)
  expect(waiting.destinations.map(item => item.value)).toEqual(["inbox", "decisions", "submissions"])
  expect(waiting.reviews.map(item => item.id)).not.toContain("awaiting-update")
  const results = searchPalette(translate, state, true, "KEEP THE SUMMARY")
  expect(results.decisions.map(entry => entry.id)).toEqual(["D-0001"])
  expect(results.destinations).toEqual([])
})
