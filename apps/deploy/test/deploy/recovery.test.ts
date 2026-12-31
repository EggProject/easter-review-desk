import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { errorText } from "@easter-review-desk/deployment-settings/deployment-settings"
import { config } from "../../src/operations.ts"
import { installed, scenario } from "../support/deploy-run.ts"
import { nasDir } from "../support/fake-dsm.ts"
import { exampleValues } from "../support/nas-settings.ts"

describe("an existing project without saved NAS settings", () => {
  it.effect.each([config.output.authEnv, config.output.resticEnv, config.output.postgresPassword])(
    "stops before replacing a missing %s", (key) => Effect.gen(function* () {
      const project = { id: "existing", name: exampleValues.get("PROJECT_NAME") ?? "" }
      const { run, dsm } = scenario({ script: { project, files: installed() } })
      dsm.files.get(nasDir)?.delete(config.output.settings)
      dsm.files.get(nasDir)?.delete(key)
      const error = yield* Effect.flip(run)
      expect(errorText(error)).toContain(key + ": hiányzik")
      expect(dsm.calls.some(({ method }) => ["upload", "stop", "create", "update"].includes(method))).toBe(false)
    }),
  )
})
