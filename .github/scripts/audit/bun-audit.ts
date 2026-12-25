import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ci } from "../config.ts"
import { isTolerated } from "./advisories.ts"
import { unjudgedPackages } from "./bun-lock.ts"
import { identifierOf, isBunReport, type BunReport } from "./bun-report.ts"
import { cleanEnvironment, runProgram, withEmptyDirectory } from "./program.ts"
import { FOUND, PASSED, type Result } from "./result.ts"
import type { Checkout } from "./tracked-files.ts"

interface BunAnswer {
  readonly hasFinding: boolean
  readonly report: BunReport
}

// The lockfile stands alone in a directory that is also the home folder: a bunfig.toml or an .npmrc could name another registry for a scope, and Bun leaves out the packages of a registry that knows no advisories.
async function runAudit(lockFile: string, registry: string, ignored: readonly string[]): Promise<BunAnswer> {
  const { errors, output, status } = await withEmptyDirectory(async (directory) => {
    await writeFile(join(directory, "bun.lock"), lockFile)
    // Bun asks about every package of the lockfile, whatever the package.json says, and does not run without one.
    await writeFile(join(directory, "package.json"), "{}")
    return runProgram(ci.root.bun, [
      "audit", "--json", `--audit-level=${ci.audit.auditLevel}`, `--registry=${registry}`, ...ignored.map((identifier) => `--ignore=${identifier}`),
    ], { directory, environment: { ...cleanEnvironment(), HOME: directory } })
  })
  const report = parse(output)
  // Bun ends with 1 for a finding and for a failure. Only after an answer of the registry does it print a report.
  if ((status !== 0 && status !== 1) || !isBunReport(report)) {
    throw new Error(`bun audit gave no report. When the registry does not answer, run the check again. Bun ended with ${String(status)} and printed:\n${output}${errors}`)
  }
  return { hasFinding: status === 1, report }
}

function parse(output: string): unknown {
  try {
    return JSON.parse(output)
  } catch {
    return undefined
  }
}

// An empty answer of the registry looks like one without a vulnerability, so the same command is also asked about a package that is known to be vulnerable.
async function askAboutVulnerablePackage(registry: string): Promise<void> {
  const { name, version } = ci.audit.vulnerablePackage
  const lockFile = JSON.stringify({
    lockfileVersion: 1,
    workspaces: { "": { name: "control", dependencies: { [name]: version } } },
    packages: { [name]: [`${name}@${version}`, "", {}, ""] },
  })
  const { hasFinding, report } = await runAudit(lockFile, registry, [])
  if (!hasFinding || !Object.hasOwn(report, name)) {
    throw new Error(`bun audit did not report the vulnerable package ${name} ${version}, about which it is asked each time. Run the check again.`)
  }
}

export async function auditBunLock(root: string, file: string, { readText }: Checkout, registry: string, exceptions: readonly string[]): Promise<Result> {
  const lockFile = await readText(join(root, file))
  // One after the other: a failure of one would leave the other running, with its directory.
  const { hasFinding, report } = await runAudit(lockFile, registry, exceptions)
  await askAboutVulnerablePackage(registry)
  // After Bun has read the lockfile, so that a file that Bun cannot read fails with the reason of Bun.
  const unjudged = unjudgedPackages(lockFile)
  if (unjudged.length > 0) {
    throw new Error(`bun audit asks no registry about these packages of ${file}: ${unjudged.join(", ")}. Ask for a version of the registry there.`)
  }
  const advisories = Object.entries(report).flatMap(([name, found]) => found.map((advisory) => {
    const isBlocking = !isTolerated(advisory.severity)
    return { advisory, identifier: identifierOf(advisory), isBlocking, isException: isBlocking && exceptions.includes(identifierOf(advisory)), name }
  }))
  // Bun takes a severity that it does not know for a low one.
  const isRed = advisories.some(({ isBlocking, isException }) => isBlocking && !isException)
  if (hasFinding && !isRed) throw new Error("bun audit has a finding that its report does not show.")
  const used = new Set(advisories.filter(({ isException }) => isException).map(({ identifier }) => identifier))
  return {
    lines: [
      `${file}: ${advisories.length} known vulnerabilities, ${used.size} of them with an exception`,
      ...advisories.map(({ advisory, isException, name }) =>
        `  ${isException ? "exception, " : ""}${advisory.severity}: ${name} ${advisory.vulnerable_versions}: ${advisory.title}, ${advisory.url}`),
      ...exceptions.filter((identifier) => !used.has(identifier)).map((identifier) =>
        `  The exception ${identifier} is not needed any more: remove it from .github/scripts/config.json and from docs/security/audit-exceptions.md.`),
    ],
    status: isRed ? FOUND : PASSED,
  }
}
