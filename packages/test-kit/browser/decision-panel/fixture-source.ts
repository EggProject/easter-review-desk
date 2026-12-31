import { suite } from "./config.ts"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"
import { compilerRuntimeAliasSource } from "@easter-review-desk/browser-harness/browser/compiler-runtime-alias"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Fixture</title>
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

import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(root)},
  resolve: {
    alias: [
      { find: "@", replacement: ${JSON.stringify(webSrc)} },
      ${compilerRuntimeAliasSource},
    ],
  },
}))
`
}

function mainTsx(): string {
  return `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { ThemeProvider } from "@/components/theme-provider"
import "./fixture.css"
import { FixtureRoot } from "./fixture-app"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Missing #root element")

await createTranslations()
createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <FixtureRoot />
    </ThemeProvider>
  </StrictMode>
)
`
}

function fixtureAppTsx(clock: string): string {
  return `import { useEffect, useState } from "react"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveDialog } from "@/components/review/leave-guard"
import {
  LeaveGuardProvider,
  useLeaveGuard,
} from "@easter-review-desk/review-state/components/review/leave-guard"
import { ReviewFrame } from "@/components/review/review-frame"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState, Review } from "@easter-review-desk/review-state/lib/types"

// The clock stands still, so a labelled waiting time is the same on every run.
const CLOCK = ${JSON.stringify(clock)}

function FixtureReviewScreen({ review }: { review: Review }) {
  return (
    <ReviewFrame
      key={review.id}
      review={review}
      panel={<ReviewSidePanel review={review} />}
    >
      <div
        data-testid="fixture-viewer"
        className="m-4 flex flex-col gap-2 rounded-lg border p-4"
      >
        <p className="text-sm font-medium">{review.question}</p>
      </div>
    </ReviewFrame>
  )
}

function FixtureShell() {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const activeReview =
    state.screen.name === "review"
      ? state.reviews.find((review) => review.id === state.screen.reviewId)
      : undefined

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
            <Separator />
            {activeReview ? (
              <FixtureReviewScreen review={activeReview} />
            ) : (
              <div
                data-testid="fixture-inbox"
                className="flex flex-col gap-2 p-4"
              >
                <p className="text-sm font-medium">Várakozók</p>
                <div className="flex flex-wrap gap-2">
                  {state.reviews
                    .filter((review) => review.status === "waiting-user")
                    .map((review) => (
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
  useEffect(() => {
    const search = window.location.search
    // The snapshot is asked for by the same origin, so the chosen item set travels in a cookie.
    const set = new URLSearchParams(search).get("set") ?? ""
    document.cookie = \`deck-set=\${encodeURIComponent(set)}; path=/\`
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(search, snapshot), CLOCK))
    })
  }, [])

  if (!initialState) return null
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
      <AppShellProviders>
        <LeaveGuardProvider dialog={LeaveDialog}>
          <FixtureShell />
        </LeaveGuardProvider>
      </AppShellProviders>
    </DeskProvider>
  )
}
`
}

export async function writeFixtureProject(
  tmpRoot: string,
  webFolder: string,
  clock: string
): Promise<string> {
  const webSrc = join(webFolder, "src")
  const outDir = join(tmpRoot, suite.outputDirectory)
  await mkdir(tmpRoot, { recursive: true })
  await symlink(join(webFolder, "node_modules"), join(tmpRoot, "node_modules"))
  await writeFile(join(tmpRoot, "index.html"), indexHtml(), "utf8")
  await writeFile(join(tmpRoot, "fixture.css"), fixtureCss(webSrc), "utf8")
  await writeFile(join(tmpRoot, "vite.config.mts"), viteConfig(tmpRoot, webSrc), "utf8")
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(clock), "utf8")
  return outDir
}
