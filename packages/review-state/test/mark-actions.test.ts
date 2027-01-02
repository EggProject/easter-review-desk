import { afterEach, describe, expect, it } from "@effect/vitest"
import { createTranslations, getI18n, setI18n } from "@easter-review-desk/i18n/react"
import { createElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { vi } from "vitest"
import {
  MarkActionsProvider, useMarkActions, type MarkActions,
} from "../src/components/review/marks/mark-actions.ts"
import { reportMarkError } from "../src/components/review/marks/mark-error.ts"

const previous = getI18n()

afterEach(() => {
  setI18n(previous)
  vi.restoreAllMocks()
})

function Consumer({ expected }: { expected: MarkActions }) {
  return useMarkActions() === expected ? "current" : "different"
}

describe("mark actions", () => {
  it("uses the nearest review actions and leaves the outer review intact", () => {
    const outer = { updateMark: vi.fn(), deleteMark: vi.fn() }
    const inner = { updateMark: vi.fn(), deleteMark: vi.fn() }
    const before = createElement(Consumer, { expected: outer })
    const nested = createElement(MarkActionsProvider, {
      actions: inner,
      children: createElement(Consumer, { expected: inner }),
    })
    const after = createElement(Consumer, { expected: outer })
    const children = createElement("div", null, before, nested, after)
    const page = createElement(MarkActionsProvider, { actions: outer, children })
    expect(renderToStaticMarkup(page)).toBe("<div>currentcurrentcurrent</div>")
  })

  it("refuses to edit without a review", () => {
    const expected = { updateMark: vi.fn(), deleteMark: vi.fn() }
    expect(() => renderToStaticMarkup(createElement(Consumer, { expected })))
      .toThrow("MarkActionsProvider is missing")
  })
})

for (const language of ["hu", "en"] as const) {
  for (const title of ["markFailed", "imageMarkFailed", "deleteFailed"] as const) {
    it(`sends a translated ${title} notification in ${language}`, async () => {
      const translations = await createTranslations(language, { lang: "" })
      const add = vi.fn<(notice: { type: "error"; title: ReactNode; description: ReactNode }) => void>()
      reportMarkError({ add }, title, new SyntaxError())
      expect(add).toHaveBeenCalledOnce()
      const notice = add.mock.calls[0]?.[0]
      expect(notice?.type).toBe("error")
      expect(renderToStaticMarkup(notice?.title)).toBe(translations.t(`feedback.${title}`, { ns: "web" }))
      expect(renderToStaticMarkup(notice?.description)).toBe(translations.t("server.invalidResponse"))
    })
  }
}
