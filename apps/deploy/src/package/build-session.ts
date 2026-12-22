import { Effect, Schema } from "effect"
import { buildLabel, containsBuilderNode, createBuilder, inspectBuilder, newBuilder, removeBuilder } from "../process/builder.ts"
import { capture } from "../process/command.ts"
import { Report } from "../terminal/report.ts"

export class ImageInUse extends Schema.TaggedError<ImageInUse>()("ImageInUse", { image: Schema.String }) {
  override get message() {
    return `A helyi Docker-címke már létezik, nem írom felül: ${this.image}`
  }
}

export const imagePresent = (image: string, owner?: string) =>
  capture("docker", ["image", "ls", "--quiet", "--filter", `reference=${image}`,
    ...(owner ? ["--filter", `label=${buildLabel(owner)}`] : [])]).pipe(Effect.map(output => output.trim() !== ""))

export const acquireBuild = Effect.fnUntraced(function* (images: readonly string[]) {
  for (const image of images) {
    if (yield* imagePresent(image)) return yield* new ImageInUse({ image })
  }
  const builder = newBuilder()
  yield* capture("docker", createBuilder(builder)).pipe(Effect.tapError(() => Effect.gen(function* () {
    // A failed create can still have registered this run's private Buildx node.
    const output = yield* capture("docker", inspectBuilder(builder))
    if (containsBuilderNode(output, builder)) yield* capture("docker", removeBuilder(builder))
  }).pipe(
    Effect.catch(() => Report.use(report => report.problem(`A takarítás sikertelen: ${builder} (${builder})`))),
  )))
  return builder
})

// A failed build may already have loaded a tag. Only remove tags that still carry this build's label.
export const releaseBuild = Effect.fnUntraced(function* (images: readonly string[], builder: string) {
  const clean = (name: string, args: string[], image?: string) => Effect.gen(function* () {
    if (image === undefined || (yield* imagePresent(image, builder))) yield* capture("docker", args)
  }).pipe(Effect.tapError(() => Report.use(report => report.problem(`A takarítás sikertelen: ${name} (${builder})`))))
  yield* Effect.all([
    ...images.map(image => clean(image, ["image", "rm", "--no-prune", image], image)),
    clean(builder, removeBuilder(builder)),
  ], { mode: "result" }).pipe(Effect.flatMap(results => {
    for (const result of results) if (result._tag === "Failure") return Effect.fail(result.failure)
    return Effect.void
  }))
})
