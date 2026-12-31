import { receivePage } from "../../../../scripts/browser/receive-page.mts"
import { symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { compilerRuntimeAliasSource } from "../../src/browser/compiler-runtime-alias.ts"

const web = fileURLToPath(new URL("../../../../apps/web/", import.meta.url))
const src = join(web, "src")

const entry = `import { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ThemeProvider } from "@/components/theme-provider"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState } from "@easter-review-desk/review-state/lib/types"
import { DecisionsScreen } from "@/screens/decisions"
import { InboxScreen } from "@/screens/inbox"
import "./fixture.css"

function Shell() {
  const { state } = useDesk()
  const [navigation, setNavigation] = useState<{ reviewId: string; decisionId: string }>()
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div className="relative flex min-h-full flex-col">
            <AppHeader />
            {state.screen.name === "inbox" && <InboxScreen />}
            {state.screen.name === "decisions" && (
              <DecisionsScreen onOpenReview={(reviewId, decisionId) => setNavigation({ reviewId, decisionId })} />
            )}
            {navigation && <div hidden data-testid="navigation">{JSON.stringify(navigation)}</div>}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}

function Fixture() {
  const [state, setState] = useState<DeskState>()
  useEffect(() => readInitialSnapshot((snapshot) =>
    setState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(window.location.search, snapshot), "2026-01-05T00:00:00Z"))
  ), [])
  if (!state) return null
  return (
    <ThemeProvider defaultTheme="light">
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={state}>
        <LeaveGuardProvider dialog={LeaveDialog}>
          <AppShellProviders><Shell /></AppShellProviders>
        </LeaveGuardProvider>
      </DeskProvider>
    </ThemeProvider>
  )
}

const root = document.getElementById("root")
if (root === null) throw new Error("Missing fixture root")
await createTranslations()
createRoot(root).render(<Fixture />)
`

export async function writeProject(folder: string) {
  const dist = join(folder, "dist")
  await symlink(join(web, "node_modules"), join(folder, "node_modules"))
  await Promise.all([
    writeFile(join(folder, "index.html"), `<!doctype html>
<html lang="hu">
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Review Desk</title>
<div id="root"></div>
<script type="module" src="/main.tsx"></script>
</html>`),
    writeFile(join(folder, "main.tsx"), entry),
    writeFile(join(folder, "fixture.css"), `@import "${join(src, "index.css")}";
@source "${src}";`),
    writeFile(join(folder, "vite.config.mts"), `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(folder)},
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(src)} },
    ${compilerRuntimeAliasSource},
  ] },
}))`),
  ])
  return dist
}

export function buildFixture(folder: string) {
  return receivePage("decision-history", folder)
}
