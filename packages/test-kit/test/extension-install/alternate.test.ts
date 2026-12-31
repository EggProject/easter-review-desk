import raw from "@easter-review-desk/browser-harness/config/extension-install.json" with { type: "json" }
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { installation as defaults } from "@easter-review-desk/browser-harness/browser/extension-install/settings"

it("uses alternate launch, profile and desktop settings across process boundaries", async () => {
  const folder = await mkdtemp(join(tmpdir(), "installation-tools-"))
  const python = join(folder, "python3")
  const driver = join(folder, "driver")
  const chrome = { ...defaults.chrome, width: defaults.chrome.width + 1, mockKeychain: false }
  const profile = { ...defaults.profile, prefix: "isolated-", directory: "Profile 2", preferences: "Plain", securePreferences: "Secure", unpackedLocation: defaults.profile.unpackedLocation + 1 }
  const linux = { ...defaults.linux, python, desktop: 2, nameLine: 1 }
  const swift = join(folder, "swift")
  const mac = { ...defaults.driver, swift, layer: 2, maxElements: 7, includeScreenshot: true, maxImageDimension: Math.max(chrome.width, chrome.height) }
  const installation = { ...defaults, chrome, profile, linux, driver: mac }
  vi.resetModules()
  vi.doMock("@easter-review-desk/browser-harness/config/extension-install.json", () => ({ default: { ...raw, installation } }))
  try {
    const { chromeArguments } = await import("@easter-review-desk/browser-harness/browser/extension-install/chrome/chrome-process")
    const { createProfile, readProfileState, removeProfile } = await import("@easter-review-desk/browser-harness/browser/extension-install/chrome/profile")
    const path = await createProfile()
    try {
      expect(path).toContain(profile.prefix)
      const args = chromeArguments(path)
      expect(args).toContain(`--user-data-dir=${path}`)
      expect(args).toContain(`--profile-directory=${profile.directory}`)
      expect(args).toContain(`--window-size=${String(chrome.width)},${String(chrome.height)}`)
      expect(args).not.toContain("--use-mock-keychain")
      expect(args.join(" ")).not.toMatch(/remote-debugging|load-extension/)
      const directory = join(path, profile.directory)
      await mkdir(directory)
      await writeFile(join(directory, profile.preferences), JSON.stringify({ extensions: { ui: { developer_mode: true } } }))
      const settings = { loaded: { location: profile.unpackedLocation }, other: { location: defaults.profile.unpackedLocation } }
      await writeFile(join(directory, profile.securePreferences), JSON.stringify({ extensions: { settings } }))
      expect(await readProfileState(path)).toEqual({ developerMode: true, extensions: ["loaded"] })
    } finally {
      await removeProfile(path)
    }
    await expect(readdir(path)).rejects.toMatchObject({ code: "ENOENT" })

    await writeFile(python, '#!/bin/sh\nprintf "%s\\0" "$@" > "$0.args"\n', { mode: 0o700 })
    const { desktopClick, chooseLinuxFolder } = await import("@easter-review-desk/browser-harness/browser/extension-install/linux/linux")
    for (const action of [desktopClick, chooseLinuxFolder]) {
      await action(folder, new AbortController().signal)
      const [flag, script, ...args] = (await readFile(python + ".args", "utf8")).split("\0")
      expect(flag).toBe("-c")
      expect(args).toEqual([folder, String(linux.desktop), String(linux.nameLine), ""])
      expect(script).toContain("context.iteration(True)")
      expect(script).toContain("doAction(0)")
      expect(script).not.toMatch(/sleep\(|monotonic\(|mousemove/)
    }

    await writeFile(driver, `#!/bin/sh
echo "$2" > "$0.tool"
echo "$3" > "$0.args"
if [ "$2" = bring_to_front ]; then
  cat "$0.focus"
  exit
fi
echo '{"windows":[{"window_id":1,"title":"visible","layer":2,"is_on_screen":true},{"window_id":2,"title":"hidden","layer":2,"is_on_screen":false},{"window_id":3,"title":"other","layer":1,"is_on_screen":true}],"elements":[],"screenshot_width":42,"screenshot_height":24}'
`, { mode: 0o700 })
    const { createCuaDriver } = await import("@easter-review-desk/browser-harness/browser/extension-install/macos/cua-driver")
    const cua = createCuaDriver(driver)
    expect(await cua.windows(1)).toEqual([{ id: 1, title: "visible" }])
    await writeFile(swift, `#!/bin/sh
echo slash
`, { mode: 0o700 })
    const focus = { verified: true, focused: true, unobstructed: true }
    for (const key of Object.keys(focus)) {
      await writeFile(driver + ".focus", JSON.stringify({ exact_window_effect: { ...focus, [key]: false } }))
      await expect(cua.focusPicker(1, 7)).rejects.toThrow(key)
    }
    await writeFile(driver + ".focus", JSON.stringify({ exact_window_effect: focus }))
    await cua.focusPicker(1, 7)
    expect((await readFile(driver + ".tool", "utf8")).trim()).toBe("bring_to_front")
    expect(JSON.parse(await readFile(driver + ".args", "utf8"))).toEqual({ pid: 1, window_id: 7 })
    await writeFile(swift, `#!/bin/sh
echo unsupported
`)
    await expect(cua.focusPicker(1, 7)).rejects.toThrow("U.S. keyboard layout")
    await cua.elements(1, 1, "query")
    expect(JSON.parse(await readFile(driver + ".args", "utf8"))).toMatchObject({ include_screenshot: true, max_elements: mac.maxElements })
    await cua.screenshot(1, 1, "shot.png")
    expect(JSON.parse(await readFile(driver + ".args", "utf8"))).toMatchObject({ max_image_dimension: mac.maxImageDimension, screenshot_out_file: "shot.png" })
  } finally {
    vi.doUnmock("@easter-review-desk/browser-harness/config/extension-install.json")
    vi.resetModules()
    await rm(folder, { recursive: true, force: true })
  }
})
