import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { Schema } from "effect"
import { describeFailure, InstallError } from "../cli/install-error.ts"
import { installation } from "../settings.ts"

const execute = promisify(execFile)

const windowList = Schema.Struct({
  windows: Schema.Array(Schema.Struct({
    window_id: Schema.Int,
    title: Schema.String,
    layer: Schema.Int,
    is_on_screen: Schema.Boolean,
  })),
})

const elementList = Schema.Struct({
  elements: Schema.Array(Schema.Struct({
    role: Schema.String,
    label: Schema.optional(Schema.String),
    value: Schema.optional(Schema.Union([Schema.String, Schema.Number, Schema.Boolean])),
  })),
})

const slashKey = fileURLToPath(new URL("./slash-key.swift", import.meta.url))
const focusedPicker = Schema.decodeUnknownSync(Schema.Struct({
  exact_window_effect: Schema.Struct({
    verified: Schema.Literal(true),
    focused: Schema.Literal(true),
    unobstructed: Schema.Literal(true),
  }),
}))

const stepsResult = Schema.Struct({ ok: Schema.Boolean })

const screenshotResult = Schema.Struct({
  screenshot_width: Schema.Int,
  screenshot_height: Schema.Int,
})

const decodeWindows = Schema.decodeUnknownSync(windowList)
const decodeElements = Schema.decodeUnknownSync(elementList)
const decodeSteps = Schema.decodeUnknownSync(stepsResult)
const decodeScreenshot = Schema.decodeUnknownSync(screenshotResult)

export interface WindowInfo {
  readonly id: number
  readonly title: string
}

export interface ElementInfo {
  readonly role: string
  readonly label: string | undefined
  readonly value: string | undefined
}

// The fields the driver's run_steps checks accept; `name` matches the element label.
export interface Check {
  readonly role?: string
  readonly name?: string
  readonly text?: string
  readonly value?: string
  readonly enabled?: boolean
  readonly gone?: boolean
}

export interface Action {
  readonly tool: "click" | "set_value" | "press_key"
  readonly args: {
    readonly role?: string
    readonly name?: string
    readonly value?: string
    readonly key?: string
    readonly delivery_mode?: "foreground"
  }
  readonly expect?: ReadonlyArray<Check>
}

// A step may also be only checks that have to hold.
export type Step = Action | { readonly expect: ReadonlyArray<Check> }

export interface CuaDriver {
  focusPicker(pid: number, windowId: number): Promise<void>
  windows(pid: number): Promise<ReadonlyArray<WindowInfo>>
  elements(pid: number, windowId: number, query: string): Promise<ReadonlyArray<ElementInfo>>
  run(pid: number, windowId: number, steps: ReadonlyArray<Step>): Promise<void>
  screenshot(pid: number, windowId: number, file: string): Promise<{ width: number; height: number }>
}

export function createCuaDriver(binary: string): CuaDriver {
  async function call(tool: string, args: object): Promise<unknown> {
    let stdout: string
    try {
      stdout = (await execute(binary, ["call", tool, JSON.stringify(args)], { maxBuffer: installation.driver.maxBufferBytes })).stdout
    } catch (cause) {
      const output = cause instanceof Error && "stdout" in cause && typeof cause.stdout === "string" ? cause.stdout.trim() : ""
      throw new InstallError(`cua-driver ${tool} failed: ${output === "" ? describeFailure(cause) : output}`, { cause })
    }
    const result: unknown = JSON.parse(stdout)
    return result
  }

  return {
    async focusPicker(pid, windowId) {
      focusedPicker(await call("bring_to_front", { pid, window_id: windowId }))
      const { stdout } = await execute(installation.driver.swift, [slashKey])
      if (stdout.trim() !== "slash") {
        throw new InstallError("Select the U.S. keyboard layout before running the macOS folder picker check")
      }
    },
    async windows(pid) {
      const { windows } = decodeWindows(await call("list_windows", { pid }))
      // A closed panel or bubble stays in the list for a while with is_on_screen false.
      return windows.filter((window) => window.layer === installation.driver.layer && window.is_on_screen).map((window) => ({ id: window.window_id, title: window.title }))
    },
    async elements(pid, windowId, query) {
      const { elements } = decodeElements(
        await call("get_window_state", {
          pid,
          window_id: windowId,
          include_screenshot: installation.driver.includeScreenshot,
          tree_format: "elements",
          query,
          max_elements: installation.driver.maxElements,
        }),
      )
      return elements.map(({ role, label, value }) => ({ role, label, value: value === undefined ? undefined : String(value) }))
    },
    async run(pid, windowId, steps) {
      const { ok } = decodeSteps(await call("run_steps", { pid, window_id: windowId, steps }))
      if (!ok) throw new InstallError(`cua-driver run_steps did not finish: ${JSON.stringify(steps)}`)
    },
    async screenshot(pid, windowId, file) {
      const result = decodeScreenshot(
        await call("get_window_state", {
          pid,
          window_id: windowId,
          include_accessibility_tree: false,
          max_image_dimension: installation.driver.maxImageDimension,
          screenshot_out_file: file,
        }),
      )
      return { width: result.screenshot_width, height: result.screenshot_height }
    },
  }
}
