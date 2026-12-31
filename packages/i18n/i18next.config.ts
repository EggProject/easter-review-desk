import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { defineConfig } from "i18next-cli"
import { decodeI18nConfig } from "@easter-review-desk/translations/config"
import settings from "./config.json" with { type: "json" }

const i18nConfig = decodeI18nConfig(settings)
const { defaultLanguage, extract, types, lint, status, identicalValues, defaultNamespace } = i18nConfig

export default defineConfig({
  locales: [...Language.literals],
  extract: {
    input: [...extract.input],
    ignore: [...extract.ignore],
    output: extract.output,
    defaultNS: defaultNamespace,
    primaryLanguage: defaultLanguage,
  },
  types: {
    ...types,
    input: extract.output.replace("{{language}}", defaultLanguage).replace("{{namespace}}", "*"),
  },
  lint: {
    ...lint,
    acceptedAttributes: [...lint.acceptedAttributes],
    ignoredAttributes: i18nConfig.literalGate.attributes.map(({ name }) => name),
  },
  status: { ...status, ignoreKeys: identicalValues.map(({ key }) => key) },
})
