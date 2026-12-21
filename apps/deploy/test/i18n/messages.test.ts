import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { keyHelp } from "../../src/config/help.ts"
import { nasKeys } from "../../src/config/nas-fields.ts"
import { ConfigInvalid } from "../../src/config/read.ts"
import { SettingsConflict } from "../../src/config/conflict.ts"
import { DsmRefused, LoginRefused } from "../../src/dsm/errors.ts"
import { InputClosed } from "../../src/terminal/prompt.ts"
import { guideText, translate } from "../../src/i18n/index.ts"
import guides from "../../locales/guides.json" with { type: "json" }

describe("installer languages", () => {
  it.effect("explains every setting and every operator step in both languages", () => Effect.sync(() => {
    for (const key of nasKeys) {
      const help = keyHelp(key)
      expect(help.length, key).toBeGreaterThan(0)
      for (const line of help) {
        expect(translate(line, "hu")).toBe(line)
        expect(translate(line, "en"), key).not.toBe(line)
      }
    }
    for (const { hu, en } of Object.values(guides)) {
      expect(translate(hu, "en"), hu).toBe(en)
      expect(translate(hu, "hu")).toBe(hu)
    }
  }))

  it.effect("preserves literal user data even when it looks like a message or placeholder", () => Effect.sync(() => {
    const raw = "hiányzik {0} $& $1"
    expect(translate(guideText("storePassword", "desk", raw), "en")).toContain(raw)
    expect(translate("Bejelentkezés: bejelentkezés @ nas:5001", "en")).toBe("Signing in as bejelentkezés at nas:5001")
    const error = new ConfigInvalid({ source: "/tmp/settings", problems: [
      { key: "NAS_HOST", message: "a NAS IP-címe vagy DNS-neve kell, kapott érték: hiányzik" },
      { key: "1. sor", message: "nem KULCS=érték alakú sor" },
    ] })
    expect(translate(error.message, "en")).toBe([
      "Invalid settings in /tmp/settings",
      "  NAS_HOST: Enter the IP address or DNS name of the NAS. Received hiányzik",
      "  Line 1: Expected KEY=value",
    ].join("\n"))
    expect(translate(error.message, "hu")).toBe(error.message)
    const conflict = new SettingsConflict({ stored: "nas.env", conflicts: [{ key: "TZ", stored: "UTC", given: "Europe/Budapest" }] })
    expect(translate(conflict.message, "en")).toContain("  TZ on NAS = UTC, provided = Europe/Budapest")
  }))

  it.effect("translates nested DSM operations, error codes, prompts and numbered instructions", () => Effect.sync(() => {
    const error = new DsmRefused({ step: "feltöltés (nas.env)", code: 400 })
    expect(translate(error.message, "en")).toBe("Uploading nas.env failed (DSM code 400).")
    const login = new LoginRefused({ reason: "credentials", code: 400 })
    expect(translate(login.message, "en")).toBe("Sign-in failed. Incorrect username or password (DSM code 400)")
    const input = new InputClosed({ question: "DSM-jelszó: " })
    expect(translate(input.message, "en")).toBe("Input closed during DSM password:")
    expect(translate(`  3. ${guideText("saveKeys", "/volume1/docker", "tailscale.env")}`, "en"))
      .toContain("  3. In File Station open /volume1/docker/tailscale.env.")
  }))
})
