import { randomBytes } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { ci } from "../config.ts"
import { PACKAGE_FOLDER } from "./lock-entries.ts"
import { readNpmLock, type NpmLock } from "./npm-lock.ts"
import { runNpm } from "./npm-program.ts"
import { describeVulnerability, isBlocking, readVulnerabilities, type Vulnerability } from "./npm-report.ts"
import { withEmptyDirectory, type Run } from "./program.ts"
import type { Registry } from "./registry.ts"
import { FOUND, PASSED, type Result } from "./result.ts"
import type { Checkout } from "./tracked-files.ts"

// The lockfile stands alone in a directory, because its entries are prepared for npm audit and differ from those in the checkout.
async function runAudit(text: string, registry: string): Promise<Run> {
  return withEmptyDirectory(async (directory) => {
    await writeFile(join(directory, "package-lock.json"), text)
    return runNpm(directory, [
      "audit", "--json", "--package-lock-only", `--registry=${registry}`,
      // Without it npm looks for the project in the directories above.
      `--prefix=${directory}`,
    ])
  })
}

// Asks about one more package that is known to be vulnerable: without it, an answer that says nothing would look like one without a vulnerability.
async function findVulnerabilities({ content }: NpmLock, registry: string): Promise<readonly Vulnerability[]> {
  const { vulnerablePackage } = ci.audit
  // No entry of the lockfile has this name. In a UUID npm replaces the digits by asterisks.
  const control = `${PACKAGE_FOLDER}${randomBytes(8).toString("hex")}`
  const packages = { ...content.packages, [control]: vulnerablePackage }
  const { errors, output } = await runAudit(JSON.stringify({ ...content, packages }), registry)
  const found = readVulnerabilities(output)
  if (!found.some(({ nodes }) => nodes.includes(control))) {
    throw new Error(`npm audit did not report the vulnerable package ${vulnerablePackage.name} ${vulnerablePackage.version}, about which it is asked each time. When the registry does not answer, run the check again. npm printed:\n${output}${errors}`)
  }
  return found.filter(({ nodes }) => nodes.some((node) => node !== control))
}

export async function auditNpmLock(root: string, file: string, checkout: Checkout, registry: Registry): Promise<Result> {
  const lock = await readNpmLock(join(root, file), checkout, registry)
  const vulnerable = await findVulnerabilities(lock, registry.address)
  return {
    lines: [
      `${file}: ${lock.length} packages, ${vulnerable.length} with a known vulnerability`,
      ...vulnerable.flatMap(describeVulnerability),
    ],
    status: vulnerable.some(isBlocking) ? FOUND : PASSED,
  }
}
