import { Command, CommanderError } from "commander"
import { Option } from "effect"
import type { DeployOptions } from "../deploy/run.ts"
import type { Language } from "../report-event.ts"
import type { Settings } from "../settings.ts"
import { secretArguments } from "./arguments.ts"
import messages from "./messages.json" with { type: "json" }

type Operation =
  | { kind: "print"; text: string }
  | { kind: "error"; text: string; code: number }
  | { kind: "deploy"; options: DeployOptions }

export function synologyCommand(language: Language) {
  const text = messages[language]
  return new Command("bun run deploy:synology")
    .description(text.description)
    .helpOption(false)
    .option("--lang <en|hu>", text.lang)
    .option(language === "hu" ? "--config <fájl>" : "--config <file>", text.config)
    .option("--check", text.check)
    .option("--funnel", text.funnel)
    .option("--insecure-tls", text.insecure)
    .option("-V, --version", text.version)
    .option("-h, --help", text.help)
    .configureHelp({
      formatHelp: (cmd, helper) => [
        cmd.description(), "", `${text.usage}: ${cmd.name()} [${text.options}]`, "", text.options,
        ...helper.visibleOptions(cmd).map((option) => `  ${helper.optionTerm(option).padEnd(helper.longestOptionTermLength(cmd, helper))}  ${option.description}`),
      ].join("\n"),
    })
    .configureOutput({ writeErr: () => undefined })
    .exitOverride()
}

// Resolve the language before formatting help or reporting a parse error.
export function command(config: Settings, args: readonly string[], fallback: string | undefined): { language: Language; operation: Operation } {
  const [name, ...tail] = args
  const flags = tail[0] === "--" ? tail.slice(1) : tail
  const language = flags.some((arg, i) => arg === "--lang=hu" || (arg === "--lang" && flags[i + 1] === "hu")) ? "hu" : "en"
  const text = messages[language]
  const error = (message: string, code = 1): { language: Language; operation: Operation } =>
    ({ language, operation: { kind: "error", text: message, code } })
  const refused = secretArguments(config, args)
  if (refused !== undefined) return error(refused.message, 65)
  if (name !== "deploy:synology") return error(text.invalid)
  const installer = synologyCommand(language)
  try {
    installer.parse(flags, { from: "user" })
  } catch (cause) {
    if (!(cause instanceof CommanderError)) throw cause
    return error(cause.message.includes("--lang") ? text.invalidLang : text.invalid)
  }
  const opts = installer.opts<Record<string, unknown>>()
  if (opts.lang !== undefined && opts.lang !== language) return error(text.invalidLang)
  if (opts.help === true || opts.version === true) {
    return { language, operation: { kind: "print", text: opts.help === true ? installer.helpInformation() : config.version } }
  }
  return { language, operation: { kind: "deploy", options: {
    configFile: Option.fromNullishOr(typeof opts.config === "string" ? opts.config : fallback),
    check: opts.check === true,
    funnel: opts.funnel === true,
    insecureTls: opts.insecureTls === true,
  } } }
}
