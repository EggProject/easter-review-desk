import { feedback } from "@/lib/desk-feedback"
import { LeaveDialog } from "@/components/review/leave-guard"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { testTranslations } from "@easter-review-desk/i18n/testing"
import { expect, it, vi } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Toaster } from "@/components/ui/toast"
import { ThemeProvider, useTheme } from "@/components/theme-provider"
import { useBatchFrames } from "@/components/review/batch/use-batch-frames"
import { useHtmlMarks } from "@/components/review/html/use-html-marks"
import { DeskProvider } from "@easter-review-desk/review-state/lib/desk-context"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ReviewScreen } from "@/screens/review"
import { buildFlight } from "@/splash/flight/flight"

vi.mock("../config.json", async (original) => {
  const { default: settings } = await original<{ default: typeof import("../config.json") }>()
  return { default: {
    ...settings,
    splash: { ...settings.splash, bounceCount: 1 },
    batchWidth: 640,
    theme: "dark",
    reviewTab: "comments",
  } }
})

vi.mock("@easter-review-desk/review-state/config.json", async (original) => {
  const { default: settings } = await original<{ default: typeof import("@easter-review-desk/review-state/config.json") }>()
  return { default: {
    ...settings,
    clock: { framePosition: 0.4, previous: ".", next: ",", fractionDigits: 2, secondDigits: 1 },
    messages: { minWidthPx: 320, maxWidthPx: 640, maxIds: 1 },
    htmlWidth: 320,
    video: { framesPerSecond: 120, frameEpsilonSeconds: 1e-6, nearestSeconds: 0.125, overlaySeconds: 0.02 },
    thumbnails: { list: 1, preview: 3, perSide: 2, minimum: 1 },
    image: { layout: "fade", zoom: 125, zooms: ["fit", 125], opacityPct: 0 },
    marks: { minDrag: 0.25, textMarginPx: 0, imageGapPx: 0, color: "purple" },
    time: { msPerMinute: 1000, showMinutesFrom: 2, minutesPerHour: 5, minutesPerDay: 20 },
    keys: { accept: "y", edit: "n", palette: "p", cancel: "F2", notifications: "F8" },
  } }
})

it("applies an alternate JSON module to the actual consumers", async () => {
  await testTranslations("hu")
  const shot = (width: number) => ({
    id: String(width), width, measuredWidth: width, height: 10, capturedAt: "", src: "", commit: "",
  })
  const review = {
    id: "", title: "", question: "", issueKey: "", sessionId: "", page: "", tags: [],
    status: "waiting-user", createdAt: "", options: [], markers: [], comments: [], rounds: [],
  } as const
  const frame = (width: number) => ({ id: String(width), page: "", shot: shot(width) })
  function InitialState() {
    const theme = useTheme()
    const html = useHtmlMarks([320, 640])
    const batch = useBatchFrames({ ...review, kind: "batch", frames: [frame(320), frame(640)] }, null)
    return [theme.mode, html.width, batch.selected?.id, batch.frames.length].join("/")
  }
  expect(renderToStaticMarkup(createElement(ThemeProvider, { children: createElement(InitialState) })))
    .toBe("dark/320/640/1")
  const pair = {
    ...review, kind: "before-after",
    sides: [
      { id: "b", label: "", shots: [shot(480)] },
      { id: "a", label: "", shots: [shot(320), shot(640), shot(960)] },
    ],
  } as const
  const images = {
    ...pair,
    sides: [
      { id: "a", label: "A", shots: [{ ...shot(320), src: "/a.png" }] },
      { id: "b", label: "B", shots: [{ ...shot(320), src: "/b.png" }] },
    ] as const,
  }
  const markup = renderToStaticMarkup(createElement(DeskProvider, {
    feedback, initialScreen: initialScreenFromSearch,
    initialState: {
      sessions: [], issues: [], reviews: [images], decisions: [], submissions: [],
      now: "2026-01-01T00:00:00Z", screen: { name: "review", reviewId: images.id },
    },
    children: createElement(LeaveGuardProvider, { dialog: LeaveDialog, children: createElement(ReviewScreen, { reviewId: images.id }) }),
  }))
  expect(markup).toContain('data-testid="image-comparison"')
  expect(markup).toContain("width:400px")
  expect(markup).toMatch(/data-side="b"[^>]+opacity:0/)
  expect(markup).toContain("125%")
  expect(markup).toMatch(/aria-selected="true"[^>]*>Megjegyzések/)
  expect(renderToStaticMarkup(createElement(Toaster, { children: null }))).toContain('aria-label="Értesítések F8"')
})

it("lets the ball bounce as often as configured", () => {
  const { segments } = buildFlight({ halfWidth: 0.6, halfHeight: 0.4 }, { center: [0, 0, 0.2], radius: 0.17 })
  // The glass and one bounce on the floor.
  expect(segments.filter(({ contact }) => contact)).toHaveLength(2)
})
