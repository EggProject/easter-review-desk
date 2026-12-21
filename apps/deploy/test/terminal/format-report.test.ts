import { stripVTControlCharacters } from "node:util"
import { describe, expect, it } from "vitest"
import { translate } from "../../src/i18n/index.ts"
import { formatReport } from "../../src/terminal/format-report.ts"

const destination = "Cél: /volume1/docker/desk • https://desk.example.ts.net • https://html.example.ts.net"
const upload = "Feltöltés: tailscale.env → /docker/desk"
const warning = "Figyelem: --insecure-tls, a DSM tanúsítványát nem ellenőrzöm."
const complete = "Ellenőrzés kész; nem változtattam semmit."

describe.each(["en", "hu"] as const)("terminal output in %s", (language) => {
  it("preserves plain streams exactly, including whitespace and multiline errors", () => {
    const plain = formatReport(language, false, undefined)
    for (const source of ["", "  1. Example", destination, upload, warning, complete]) {
      expect(plain.progress(source)).toBe(translate(source, language))
    }
    expect(plain.error("one\n  two")).toBe(`${language === "en" ? "Error" : "Hiba"}: one\n  two`)
  })

  it("separates the destination and both addresses from the build and project sections", () => {
    const terminal = formatReport(language, true, "")
    expect(terminal.progress(destination).split("\n")).toEqual([
      `  ${language === "en" ? "Folder" : "Mappa"}  /volume1/docker/desk`,
      language === "en" ? "  Desk    https://desk.example.ts.net" : "  Desk   https://desk.example.ts.net",
      language === "en" ? "  HTML    https://html.example.ts.net" : "  HTML   https://html.example.ts.net",
    ])
    expect(terminal.progress("Az app image építése: desk:tag (linux/amd64)"))
      .toContain(language === "en" ? "── Docker images\n" : "── Docker-képek\n")
    expect(terminal.progress("Projekt: desk")).toContain("── Container Manager\n")
  })

  it("flags skipped checks and preserves the numbered instructions", () => {
    const terminal = formatReport(language, true, "1")
    expect(terminal.progress("A két cím ellenőrzése kimaradt; nyisd meg egy tailnetes gépen: https://desk.example.ts.net")).toMatch(/^! /)
    expect(terminal.progress("A nyilvános címek ellenőrzése kimaradt.")).toMatch(/^! /)
    expect(terminal.progress("  1. Example")).toBe("  1. Example")
  })

  it("retains the same status cues without color for both empty and set NO_COLOR", () => {
    const colored = formatReport(language, true, undefined)
    for (const disabled of ["", "1"]) {
      const plain = formatReport(language, true, disabled)
      for (const [source, marker] of [[upload, "↑"], [warning, "!"], [complete, "✓"], ["Teendő: Docker", "──"]] as const) {
        const line = colored.progress(source)
        expect(line).not.toBe(plain.progress(source))
        expect(stripVTControlCharacters(line)).toBe(plain.progress(source))
        expect(plain.progress(source)).toContain(marker)
      }
      expect(stripVTControlCharacters(colored.error("example"))).toBe(plain.error("example"))
      expect(plain.error("example")).toBe(language === "en" ? "✗ Error: example" : "✗ Hiba: example")
    }
  })
})
