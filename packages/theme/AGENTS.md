# Theme integration tests

This workspace owns the checks shared by the four theme packages. It has
no runtime exports. Clients import the public entries of
[theme-registry](../theme-registry/AGENTS.md), [theme-styles](../theme-styles/AGENTS.md),
[theme-boot](../theme-boot/AGENTS.md) and [theme-preferences](../theme-preferences/AGENTS.md).

The tests in `test/` check colour literals, the approved design files,
the registry decoder, browser events and the generated Vite output.
Keep the tests of each package's own public entry inside that package.
Run the relevant checks from here with `mise exec -- bunx vitest run test/literals.test.ts`
or the name of the affected file.

Follow the root [development rules](../../AGENTS.md) and [review guide](../../REVIEW.md).

## Application colours

The package tests check the application sources. `test/literals.test.ts`
scans `apps/web/index.html` and all `.ts`, `.tsx`, `.css` and `.html` files under
`apps/web/src/`, `apps/extension/src/`, `packages/desk-navigation/src/`,
`packages/review-state/src/`, `packages/ui-button/src/`, `packages/ui-dialog/src/`
and the four theme packages. It includes nested entry points.
The palette, the splash artwork and the rules of the scanner have their own checks.
A failure lists the path, line, column and matching text.

Use semantic theme roles or mark tokens. The check reads Tailwind's installed
palette and distinguishes stored mark identifiers from colour values in styles.
It accepts transparent and inherited colours, including `currentColor`.
The white strip in the image viewer represents maximum difference in either
mode. The test requires the exact configured match once on that strip.
A second use in the same file also fails.
