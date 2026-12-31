import { expect, it, vi } from "vitest"
import { build } from "vite"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runInNewContext } from "node:vm"
import { themeConfig } from "@easter-review-desk/theme-registry/theme-registry"
import { themeBoot } from "@easter-review-desk/theme-boot/vite/boot"
import { splashPlugin } from "@easter-review-desk/theme-boot/theme-boot"
import { config, decodeConfig } from "../src/config.ts"
import { buildFlight } from "../src/splash/flight/flight.ts"

vi.mock("../config.json", async original => {
  const { default: settings } = await original<{ default: typeof import("../config.json") }>()
  return { default: { splash: { ...settings.splash, bounceCount: 1 } } }
})

it("requires every splash parameter and rejects extra keys", () => {
  expect(Object.isFrozen(config)).toBe(true)
  expect(Object.isFrozen(config.splash)).toBe(true)
  for (const key of Object.keys(config.splash)) {
    const partial = { ...config.splash }
    Reflect.deleteProperty(partial, key)
    expect(() => decodeConfig({ splash: partial })).toThrow()
  }
  for (const input of [{}, { ...config, extra: true }, { splash: { ...config.splash, extra: true } }]) {
    expect(() => decodeConfig(input)).toThrow()
  }
})

it("does not compile a splash for a fixture without the application marker", async () => {
  const plugin = splashPlugin(() => { throw new Error("Unexpected splash build") })
  const root = await mkdtemp(join(tmpdir(), "theme-boot-"))
  try {
    await writeFile(join(root, "index.html"), "<html><body>Fixture</body></html>")
    const result = await build({ root, configFile: false, plugins: [plugin], build: { write: false } })
    const files = [result].flat().flatMap(bundle => "output" in bundle ? bundle.output : [])
    const html = files.find(file => file.fileName === "index.html")
    if (html?.type !== "asset") throw new Error("Missing fixture")
    expect(html.source).toContain("<body>Fixture</body>")
    expect(html.source).not.toContain("splash")
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it.each([true, false])("selects EggProject before startup with a retired theme (external %s)", external => {
  for (const mode of ["light", "dark"]) {
    const dataset = {}
    runInNewContext(themeBoot([themeConfig.default], "system", external), {
      document: { documentElement: { dataset } },
      localStorage: { getItem: (key: string) => key === themeConfig.modeStorageKey ? mode : "klasszikus" },
    })
    expect(dataset).toEqual({ theme: "eggproject", mode })
  }
})

it.each(["hu", "en", "invalid", null])("uses a saved web language before rendering any content (%s)", stored => {
  const documentElement = { dataset: {}, lang: "" }
  runInNewContext(themeBoot([themeConfig.default], "light", false), {
    document: { documentElement },
    localStorage: { getItem: () => stored },
  })
  expect(documentElement.lang).toBe(stored === "en" ? "en" : "hu")
})

it("rejects splash settings that cannot crumple a sheet", () => {
  const { grabs: [grab], knuckles: [knuckle], floorShadow, wallShadow } = config.splash
  for (const change of [
    { particleCount: 99 }, { particleCount: 20001 }, { particleCount: 5400.5 }, { plateCount: 0 }, { facetCount: 5001 },
    { frameCount: 106 }, { stepsPerFrame: 0 }, { contactSearchInterval: 0 }, { maximumStep: 0 }, { creaseFlow: 1.1 }, { foldLimit: 2.1 },
    { backWall: 0.01 }, { holdStarts: [] }, { holdStarts: [0.1, 0.5] }, { holdStarts: [0, 0.5, 0.5] }, { fingerCount: 65 }, { curlCount: 1.5 },
    { squeeze: [] }, { squeeze: [[0, 1], [0, 0.5]] }, { squeeze: [[0, 1.1]] }, { squeeze: [[0]] }, { damping: [[0, -1]] }, { ballRadius: [[0, 0]] },
    { grabs: [{ ...grab, x: 1.1 }] }, { grabs: [{ ...grab, target: [0, 0] }] }, { grabs: [{ ...grab, extra: 1 }] }, { knuckles: [{ ...knuckle, radius: 0 }] },
    { releaseMs: -1 }, { lightFadeMs: 0 }, { playedFrames: [[0, 0]] }, { playedFrames: [[10, 0], [20, 5]] }, { playedFrames: [[0, 0], [10, 5], [20, 5]] },
    { playedFrames: [[0, 0], [1000, config.splash.frameCount]] }, { hitSpot: [0, 1.1] }, { hitSpeed: 0 }, { hitDent: 1 }, { reboundSpeed: 0 },
    { bounceRestitution: 1.1 }, { bounceDepthGrowth: 0 }, { bounceCount: -1 }, { bounceCount: 21 }, { flightPace: [[0, 0]] }, { shakeStrength: -1 },
    { vanishSeconds: Infinity }, { wallShadow: { ...wallShadow, strength: 1.1 } }, { floorShadow: { ...floorShadow, softness: 0 } }, { spinning: true },
  ]) expect(() => decodeConfig({ ...config, splash: { ...config.splash, ...change } }), JSON.stringify(change)).toThrow()
  const boundaries = { ...config.splash, particleCount: 100, holdStarts: [0], grabs: [], knuckles: [], bounceCount: 0, playedFrames: [[0, 0], [1, config.splash.frameCount - 1]] }
  expect(decodeConfig({ ...config, splash: boundaries }).splash).toStrictEqual(boundaries)
})

it("lets the ball bounce as often as configured", () => {
  const { segments } = buildFlight({ halfWidth: 0.6, halfHeight: 0.4 }, { center: [0, 0, 0.2], radius: 0.17 })
  // The glass and one bounce on the floor.
  expect(segments.filter(({ contact }) => contact)).toHaveLength(2)
})
