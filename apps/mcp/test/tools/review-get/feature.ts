import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerReviewGet } from "../../../src/tools/review-get/register.ts"

export const register: FeatureRegistration = registerReviewGet
