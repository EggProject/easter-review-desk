import { test } from "@playwright/test"
import { checkPanelSource } from "../live-page-marks/check-source.ts"

test("the panel uses the accepted shadcn components, Tailwind classes and common theme tokens of the webapp", checkPanelSource)
