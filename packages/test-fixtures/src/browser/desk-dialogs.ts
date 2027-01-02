import { searchAll } from "@easter-review-desk/desk-navigation/lib/search/search-all"
import { config } from "@easter-review-desk/review-state/config"
import { decisionLabel } from "@easter-review-desk/review-state/lib/decision-labels"
import { sortReviews } from "@easter-review-desk/review-state/lib/review-logic"
import type { DeskState } from "@easter-review-desk/review-state/review-state"
import type { TFunction } from "@easter-review-desk/translations/translations"
import type { CommandPaletteProps } from "@easter-review-desk/ui-command-palette/command-palette"
import type { KeyboardHelpProps } from "@easter-review-desk/ui-keyboard-help/keyboard-help"

export function keyboardHelp(translate: TFunction<"web">, open: boolean): KeyboardHelpProps {
  const key = config.keys.palette.toUpperCase()
  return {
    open,
    labels: { title: translate("navigation.keys.title"), description: translate("navigation.keys.description") },
    shortcuts: [
      { keys: "J / ↓", description: translate("navigation.keys.nextRow") },
      { keys: "K / ↑", description: translate("navigation.keys.previousRow") },
      { keys: "⏎", accessibleKeys: translate("key.enter"), description: translate("navigation.keys.open") },
      { keys: "[", description: translate("navigation.keys.previousItem") },
      { keys: "]", description: translate("navigation.keys.nextItem") },
      { keys: translate("key.escape"), description: translate("navigation.keys.back") },
      { keys: "⌘" + key + " / Ctrl " + key, description: translate("navigation.search") },
    ],
  }
}

export function searchPalette(
  translate: TFunction<"web">, state: DeskState, open: boolean, query: string,
): CommandPaletteProps {
  const searching = query.trim().length > 0
  const result = searchAll(state, query, translate)
  const reviews = searching ? result.reviews
    : sortReviews(state.reviews.filter(review => review.status === "waiting-user"), "oldest")
  return {
    open,
    paletteKey: config.keys.palette,
    labels: {
      title: translate("navigation.search"),
      description: translate("navigation.palette.description"),
      placeholder: translate("navigation.palette.placeholder"),
      list: translate("ui.suggestions"),
      empty: translate("navigation.palette.empty"),
      items: translate("navigation.palette.items"),
      waiting: translate("navigation.status.user"),
      decisions: translate("navigation.decisions"),
      jump: translate("navigation.palette.jump"),
    },
    reviews: reviews.map(({ id, title }) => ({ id, title })),
    decisions: result.decisions.map(decision => ({
      id: decision.id, label: decisionLabel(decision, translate), reviewTitle: decision.reviewTitle,
    })),
    destinations: searching ? [] : [
      { value: "inbox", label: translate("navigation.inbox") },
      { value: "decisions", label: translate("navigation.decisions") },
      { value: "submissions", label: translate("navigation.submissions") },
    ],
  }
}
