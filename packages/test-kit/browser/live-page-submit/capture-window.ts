import { suite } from "./config.ts"
import { dlopen, ptr } from "bun:ffi"

const [, , rawWidth, rawHeight, filename] = process.argv
const width = Number(rawWidth)
const height = Number(rawHeight)
if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) || height <= 0 || !filename) {
  throw new Error("Expected the display width, height and PNG path")
}

const { symbols: x11 } = dlopen(suite.x11, {
  XOpenDisplay: { args: ["ptr"], returns: "ptr" },
  XDefaultScreen: { args: ["ptr"], returns: "i32" },
  XDefaultVisual: { args: ["ptr", "i32"], returns: "ptr" },
  XRootWindow: { args: ["ptr", "i32"], returns: "u64" },
  XCloseDisplay: { args: ["ptr"], returns: "i32" },
})
const { symbols: cairo } = dlopen(suite.cairo, {
  cairo_xlib_surface_create: { args: ["ptr", "u64", "ptr", "i32", "i32"], returns: "ptr" },
  cairo_surface_write_to_png: { args: ["ptr", "ptr"], returns: "i32" },
  cairo_surface_destroy: { args: ["ptr"] },
})
const display = x11.XOpenDisplay(null)
if (!display) throw new Error("The native Chrome display is unavailable")
try {
  const screen = x11.XDefaultScreen(display)
  const surface = cairo.cairo_xlib_surface_create(
    display, x11.XRootWindow(display, screen), x11.XDefaultVisual(display, screen), width, height,
  )
  try {
    const path = Buffer.from(`${filename}\0`)
    if (cairo.cairo_surface_write_to_png(surface, ptr(path)) !== 0) {
      throw new Error("Could not save the native Chrome display")
    }
  } finally {
    cairo.cairo_surface_destroy(surface)
  }
} finally {
  x11.XCloseDisplay(display)
}
