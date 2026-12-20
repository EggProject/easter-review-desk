interface BundleOptions {
  readonly configLoader: "native" | "bundle" | "runner"
  readonly emptyOutDir: boolean
}

export function bundleArgs(directory: string, options: BundleOptions): string[] {
  return [
    "run", "vite", "build", "--configLoader", options.configLoader, "--outDir", directory,
    options.emptyOutDir ? "--emptyOutDir" : "--emptyOutDir=false",
  ]
}
