import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Schema } from "effect"
import settings from "../config.json" with { type: "json" }

const required = Schema.Literal("error")
const configuration = Schema.Struct({
  defaultLanguage: Language,
  storageKey: Schema.NonEmptyString,
  defaultNamespace: Schema.NonEmptyString,
  namespaces: Schema.NonEmptyArray(Schema.NonEmptyString),
  extract: Schema.Struct({
    input: Schema.NonEmptyArray(Schema.NonEmptyString),
    ignore: Schema.Array(Schema.NonEmptyString),
    output: Schema.NonEmptyString,
  }),
  types: Schema.Struct({ output: Schema.NonEmptyString, resourcesFile: Schema.NonEmptyString }),
  lint: Schema.Struct({
    acceptedTags: Schema.Literal("all"),
    acceptedAttributes: Schema.Tuple([]),
    checkInterpolationParams: Schema.Literal(true),
    checkTranslationPlaceholders: required,
    checkTransIndices: required,
    checkConcatenation: required,
  }),
  status: Schema.Struct({ checkIdentical: required }),
  identicalValues: Schema.Array(Schema.Struct({ key: Schema.NonEmptyString, reason: Schema.NonEmptyString })),
  literalGate: Schema.Struct({
    words: Schema.Array(Schema.Struct({ pattern: Schema.NonEmptyString, reason: Schema.NonEmptyString })),
    attributes: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, reason: Schema.NonEmptyString })),
  }),
  runtimePatterns: Schema.Array(Schema.NonEmptyString),
}).check(Schema.makeFilter(({ defaultNamespace, namespaces }) =>
  namespaces.includes(defaultNamespace) && new Set(namespaces).size === namespaces.length))

export type I18nConfig = typeof configuration.Type
export const i18nConfig = Schema.decodeUnknownSync(configuration, { onExcessProperty: "error" })(settings)
export const { defaultLanguage, storageKey } = i18nConfig
