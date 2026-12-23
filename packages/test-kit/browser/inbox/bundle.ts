interface BundleOptions {
  readonly emptyOutDir: boolean
}

export function bundleArgs(directory: string, options: BundleOptions): string[] {
  return [
    "run", "build:application", "--outDir", directory,
    options.emptyOutDir ? "--emptyOutDir" : "--emptyOutDir=false",
  ]
}
