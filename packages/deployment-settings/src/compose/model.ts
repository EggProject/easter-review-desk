import { Effect, Schema } from "effect"

// The parts of the filled NAS compose file that the installer acts on.
const service = Schema.Struct({
  volumes: Schema.optional(Schema.Array(Schema.String)),
  env_file: Schema.optional(Schema.Array(Schema.String)),
})
const composeSchema = Schema.Struct({
  name: Schema.String,
  services: Schema.Record(Schema.String, service),
})

export type ComposeModel = typeof composeSchema.Type

export class ComposeInvalid extends Schema.TaggedError<ComposeInvalid>()("ComposeInvalid", {
  cause: Schema.Defect(),
}) {
  override get message() {
    return "a kitöltött compose fájl nem olvasható"
  }
}

const decode = Schema.decodeUnknownEffect(composeSchema)

export const readComposeModel = (text: string) => Effect.try({
  try: (): unknown => Bun.YAML.parse(text),
  catch: (cause) => new ComposeInvalid({ cause }),
}).pipe(Effect.flatMap((parsed) => decode(parsed).pipe(Effect.mapError((cause) => new ComposeInvalid({ cause })))))

// The host folders of every bind mount, in first-use order: the installer creates them before the project.
// A named volume (a source without a leading slash) belongs to Docker and is not a folder to create.
export const bindSources = (model: ComposeModel): readonly string[] => [
  ...new Set(Object.values(model.services).flatMap(({ volumes }) => (volumes ?? []).map((volume) => volume.split(":")[0] ?? ""))
    .filter((source) => source.startsWith("/"))),
]
