import { styleText } from "node:util"
import { Command, CommanderError } from "commander"
import catalog from "./catalog.json" with { type: "json" }
import { synologyCommand } from "./command.ts"
import messages from "./messages.json" with { type: "json" }

const args = process.argv.slice(2)
if (args[0] === "--") args.shift()
const language = args.some((arg, index) => arg === "--lang=hu" || (arg === "--lang" && args[index + 1] === "hu")) ? "hu" : "en"
const text = catalog[language]
const help = new Command("bun run help")
  .helpOption(false)
  .option("--parameters", text.parameters)
  .option("--lang <en|hu>", text.lang)
  .option("-h, --help", messages[language].help)
  .configureOutput({ writeErr: () => undefined })
  .exitOverride()

function options(command: Command) {
  const helper = command.createHelp()
  const width = helper.longestOptionTermLength(command, helper)
  return helper.visibleOptions(command).map((option) => helper.optionTerm(option).padEnd(width) + "  " + option.description)
}

function render(parameters: boolean) {
  const paint = (style: Parameters<typeof styleText>[0], value: string) =>
    process.stdout.isTTY && process.env.NO_COLOR === undefined ? styleText(style, value, { validateStream: false }) : value
  const lines = [paint(["bold", "cyan"], "◆  Review Desk  /  " + text.title), "   " + text.usage, ""]
  function row(name: string, description: string, ...flags: string[]) {
    const prefix = "   " + name.padEnd("check:root-typecheck".length) + "  "
    const wrap = process.stdout.columns < prefix.length + description.length
    lines.push(paint(["green", "bold"], prefix) + (wrap ? "\n     " : "") + description)
    if (parameters) lines.push(...flags.map((flag) => "     " + paint("cyan", "│ ") + flag), "")
  }
  const installer = synologyCommand(language)
  row("deploy:synology", installer.description(), ...options(installer))
  row("build", text.build, text.turbo)
  row("build:extension", text.extension, text.turbo)
  row("zip:extension", text.archive, text.turbo)
  row("test", text.test, text.turbo)
  row("test:sessions", text.sessions, text.turbo)
  row("browser", text.browser, text.suite)
  row("test:quality", text.quality, text.none)
  row("typecheck", text.typecheck, text.compiler)
  row("lint", text.lint, text.eslint)
  for (const check of ["root-typecheck", "root-lint", "quality", "ci-affected", "prototype", "skill-tests"]) {
    row("check:" + check, text.check, text.none)
  }
  row("help", text.help, ...options(help))
  lines.push(paint("yellow", "   " + text.missing + " · verify:release-candidate · " + text.reason))
  const command = "bun run help" + (language === "hu" ? " --lang hu" : "")
  if (!parameters) lines.push("", paint("cyan", "→  " + text.tip + "  " + command + " --parameters"))
  return lines.join("\n")
}

try {
  help.parse(args, { from: "user" })
  const flags = help.opts<Record<string, unknown>>()
  if (flags.lang !== undefined && flags.lang !== language) {
    console.error(messages[language].invalidLang)
    process.exitCode = 1
  } else {
    console.log(flags.help === true ? [help.name(), ...options(help)].join("\n") : render(flags.parameters === true))
  }
} catch (cause) {
  if (!(cause instanceof CommanderError)) throw cause
  console.error(text.invalid)
  process.exitCode = 1
}
