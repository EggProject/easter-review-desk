import { themeConfig, type Mode } from "@easter-review-desk/theme-registry/theme-registry"

interface Entry {
  readonly key: string
  readonly id: string
}

// The members of a Playwright context, page or CDP session that the helpers use.
export interface InitScripts {
  addInitScript(script: (entry: Entry) => void, entry: Entry): Promise<unknown>
}

export interface OptionsPage {
  goto(url: string): Promise<unknown>
  evaluate(script: (entry: Entry) => void, entry: Entry): Promise<unknown>
  close(): Promise<unknown>
}

export interface MediaPage {
  emulateMedia(options: { colorScheme: Mode }): Promise<unknown>
}

export interface MediaSession {
  send(method: "Emulation.setEmulatedMedia", params: { features: { name: string, value: Mode }[] }): Promise<unknown>
}

function entry(theme: string): Entry {
  if (!themeConfig.themes.some(({ id }) => id === theme)) throw new Error(`Unregistered theme: ${theme}`)
  return { key: themeConfig.storageKey, id: theme }
}

// An init script also runs in sandboxed and data: frames. Their origin is opaque, serialized as "null", and reading
// localStorage there throws a SecurityError that the page reports as an error. Such a frame cannot read the key either.
function store({ key, id }: Entry): void {
  if (globalThis.origin !== "null") localStorage.setItem(key, id)
}

// The theme boot code reads the key synchronously before the first paint, so it is written before any page script runs.
export async function selectTheme(target: InitScripts, theme: string): Promise<void> {
  await target.addInitScript(store, entry(theme))
}

// Extension pages share the extension origin's storage, so the options page writes the key for the side panel.
export async function writeExtensionTheme(context: { newPage(): Promise<OptionsPage> }, extensionId: string, theme: string): Promise<void> {
  const stored = entry(theme)
  const page = await context.newPage()
  try {
    await page.goto(`chrome-extension://${extensionId}/options.html`)
    await page.evaluate(store, stored)
  } finally {
    await page.close()
  }
}

// A Playwright page emulates the media feature itself. A target attached over CDP takes the Emulation command.
export async function emulateMode(target: MediaPage | MediaSession, mode: Mode): Promise<void> {
  if ("emulateMedia" in target) {
    await target.emulateMedia({ colorScheme: mode })
    return
  }
  await target.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: mode }] })
}
