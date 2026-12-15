import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk HTML Variants Fixture</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`
}

function fixtureCss(webSrc: string): string {
  return `@import "${join(webSrc, "index.css")}";
@source "${webSrc}";
`
}

function viteConfig(root: string, webSrc: string): string {
  return `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  root: ${JSON.stringify(root)},
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": ${JSON.stringify(webSrc)},
    },
  },
})
`
}

function mainTsx(): string {
  return `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { ThemeProvider } from "@/components/theme-provider"
import "./fixture.css"
import { FixtureRoot } from "./fixture-app"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Missing #root element")

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <FixtureRoot />
    </ThemeProvider>
  </StrictMode>
)
`
}

function fixtureAppTsx(): string {
  return `import { useEffect, useState } from "react"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { InboxFilterProvider } from "@/components/inbox-filter-context"
import type { VariantHtmlEntries } from "@/components/review/html/variant-html"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { VariantsViewer } from "@/components/review/variants/variants-viewer"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState } from "@/lib/types"

interface FixtureConfig {
  readonly htmlOrigin: string
  readonly reviewId: string
  readonly entries: VariantHtmlEntries
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isEntries(value: unknown): value is VariantHtmlEntries {
  if (!isRecord(value)) return false
  return Object.values(value).every(
    (entry) =>
      isRecord(entry) &&
      typeof entry.path === "string" &&
      typeof entry.url === "string"
  )
}

function isFixtureConfig(value: unknown): value is FixtureConfig {
  return (
    isRecord(value) &&
    typeof value.htmlOrigin === "string" &&
    typeof value.reviewId === "string" &&
    isEntries(value.entries)
  )
}

function isVariantsReview(
  review: DeskState["reviews"][number] | undefined
): review is VariantsReview {
  return review?.kind === "variants"
}

function entriesForMode(
  configured: VariantHtmlEntries,
  mode: string | null
): VariantHtmlEntries {
  if (mode !== "invalid") return configured
  const first = configured.a
  if (!first) return configured
  return {
    ...configured,
    a: { path: first.path, url: "blob:https://example.invalid/not-allowed" },
  }
}

function FixtureShell({ config }: { config: FixtureConfig }) {
  const { state, openScreen } = useDesk()
  const entryMode = new URLSearchParams(window.location.search).get("entry")
  const activeReview =
    state.screen.name === "review"
      ? state.reviews.find((review) => review.id === state.screen.reviewId)
      : undefined
  const variantsReview = isVariantsReview(activeReview)
    ? activeReview
    : undefined
  const entries = entriesForMode(config.entries, entryMode)

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div
            data-testid="fixture-screen"
            data-screen={state.screen.name}
            data-review-id={
              state.screen.name === "review" ? state.screen.reviewId : ""
            }
            className="relative flex min-h-full flex-col"
          >
            <AppHeader />
            {variantsReview ? (
              <ReviewFrame
                key={variantsReview.id}
                review={variantsReview}
                panel={<ReviewSidePanel review={variantsReview} />}
              >
                <VariantsViewer
                  key={variantsReview.id}
                  review={variantsReview}
                  htmlOrigin={config.htmlOrigin}
                  entries={entries}
                />
              </ReviewFrame>
            ) : (
              <div data-testid="fixture-inbox" className="flex flex-col gap-2 p-4">
                <p className="text-sm font-medium">Változatok</p>
                <div className="flex flex-wrap gap-2">
                  {state.reviews.map((review) => (
                    <Button
                      key={review.id}
                      variant="outline"
                      onClick={() => {
                        openScreen({ name: "review", reviewId: review.id })
                      }}
                    >
                      {review.title}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}

export function FixtureRoot() {
  const [initialState, setInitialState] = useState<DeskState>()
  const [config, setConfig] = useState<FixtureConfig>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, search))
    })
  }, [])

  useEffect(() => {
    let active = true
    void fetch("/fixture/config")
      .then(async (response) => {
        const value: unknown = await response.json()
        if (!isFixtureConfig(value)) {
          throw new Error("Invalid HTML variants fixture config")
        }
        if (active) setConfig(value)
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : String(cause))
        }
      })
    return () => {
      active = false
    }
  }, [])

  if (error !== undefined) {
    return (
      <p role="alert" data-testid="fixture-error">
        {error}
      </p>
    )
  }
  if (!initialState || config === undefined) return null

  return (
    <DeskProvider initialState={initialState}>
      <TooltipProvider>
        <Toaster>
          <LeaveGuardProvider>
            <InboxFilterProvider>
              <FixtureShell config={config} />
            </InboxFilterProvider>
          </LeaveGuardProvider>
        </Toaster>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
}

export async function writeFixtureProject(
  tmpRoot: string,
  webFolder: string
): Promise<string> {
  const webSrc = join(webFolder, "src")
  const outDir = join(tmpRoot, "dist")
  await mkdir(tmpRoot, { recursive: true })
  await symlink(join(webFolder, "node_modules"), join(tmpRoot, "node_modules"))
  await writeFile(join(tmpRoot, "index.html"), indexHtml(), "utf8")
  await writeFile(join(tmpRoot, "fixture.css"), fixtureCss(webSrc), "utf8")
  await writeFile(join(tmpRoot, "vite.config.mts"), viteConfig(tmpRoot, webSrc), "utf8")
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
