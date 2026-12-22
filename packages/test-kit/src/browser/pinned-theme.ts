import { config } from "../config.ts"
import { test as base } from "@playwright/test"
import { selectTheme, writeExtensionTheme, type InitScripts, type OptionsPage } from "./theme.ts"

// The goldens, prototype references, colour checks and evidence of the look-pinning suites were recorded in this theme,
// so every page and extension origin they open selects it before its first navigation.

// The context fixture selects the theme, so every page of the test, including those it opens itself, starts with it.
export const test = base.extend({
  context: async ({ context }, use) => {
    await selectTheme(context, config.pinnedTheme)
    await use(context)
  },
})

// A context or page that a suite creates outside the fixture.
export async function pinTheme(target: InitScripts): Promise<void> {
  await selectTheme(target, config.pinnedTheme)
}

export interface PinnedChrome {
  readonly context: InitScripts & { newPage(): Promise<OptionsPage> }
  readonly extensionId: string
}

// A Chrome with the product extension: its web pages and the extension origin, before the side panel opens.
export async function pinChrome({ context, extensionId }: PinnedChrome): Promise<void> {
  await selectTheme(context, config.pinnedTheme)
  await writeExtensionTheme(context, extensionId, config.pinnedTheme)
}
