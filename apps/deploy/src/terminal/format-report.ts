import { styleText } from "node:util"
import type { Language } from "../cli/command.ts"
import messages from "../cli/messages.json" with { type: "json" }
import headings from "../../locales/terminal.json" with { type: "json" }
import { translate } from "../i18n/index.ts"

export function formatReport(language: Language, interactive: boolean, noColor: string | undefined) {
  const titles = headings[language]
  const paint = (style: Parameters<typeof styleText>[0], text: string) =>
    interactive && noColor === undefined ? styleText(style, text, { validateStream: false }) : text
  const heading = (title: string) => paint(["bold", "cyan"], `── ${title}`)
  const section = (title: string, line: string) => `\n${heading(title)}\n  ${line}`

  function progress(source: string) {
    const line = translate(source, language)
    if (!interactive || !line) return line
    if (source.startsWith("Munkamappa:")) return section(titles.connection, line)
    if (/^(Első telepítés|Frissítés):/.test(source)) return section(titles.settings, line)
    if (source.startsWith("Az app image építése:")) return section(titles.build, line)
    if (source.startsWith("Projekt:")) return section(titles.project, line)
    if (source.startsWith("Teendő:")) return heading(line)
    if (source.startsWith("Cél: ")) {
      const [folder, desk, html] = source.slice("Cél: ".length).split(" • ")
      if (folder && desk && html) {
        const rows = [[titles.folder, folder], ["Desk", desk], ["HTML", html]] as const
        return rows.map(([label, value]) => `  ${paint("bold", label.padEnd(titles.folder.length))}  ${value}`).join("\n")
      }
    }
    if (/^(Figyelem|Hibás érték|Innen még nem érhető el|Funnel:|A DSM-munkamenet lejárt|A (két cím|nyilvános címek) ellenőrzése kimaradt)/.test(source)) {
      return paint("yellow", `! ${line}`)
    }
    if (/^(Kész:|Ellenőrzés kész)/.test(source)) return "\n" + paint(["green", "bold"], `✓ ${line}`)
    if (/^(Tailscale: mindkét cím|A csomag kész|Projekt állapota: RUNNING|Projekt leállítva:)/.test(source)) {
      return paint("green", `✓ ${line}`)
    }
    if (source.startsWith("Mappák: ")) return "  " + line.replaceAll(", ", "\n    ")
    if (source.startsWith("Feltöltés: ")) return `  ${paint("cyan", "↑")} ${line}`
    if (line.startsWith("  ")) return line.replace(/^(  \d+\.)/, (number) => paint("bold", number))
    return `  ${line}`
  }

  function error(source: string) {
    const label = messages[language].error
    const prefix = interactive ? paint(["bold", "red"], `✗ ${label}:`) : `${label}:`
    return `${prefix} ${translate(source, language)}`
  }
  return { progress, error }
}
