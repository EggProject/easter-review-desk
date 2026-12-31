import type { TFunction } from "@easter-review-desk/translations/translations"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { serverText } from "@easter-review-desk/translations/server"
import { createElement } from "react"
import { failureOf } from "./response-error.ts"

const labels = {
  languageSaveError: (t) => t("languageSaveError", { ns: "web" }),
  themeSaveError: (t) => t("themeSaveError", { ns: "web" }),
  saveFailed: (t) => t("feedback.saveFailed", { ns: "web" }),
  decisionSaved: (t) => t("feedback.decisionSaved", { ns: "web" }),
  decisionFailed: (t) => t("feedback.decisionFailed", { ns: "web" }),
  markFailed: (t) => t("feedback.markFailed", { ns: "web" }),
  imageMarkFailed: (t) => t("feedback.imageMarkFailed", { ns: "web" }),
  deleteFailed: (t) => t("feedback.deleteFailed", { ns: "web" }),
  frameFailed: (t) => t("feedback.frameFailed", { ns: "web" }),
  captureFailed: (t) => t("feedback.captureFailed", { ns: "web" }),
  noResponse: (t) => t("feedback.noResponse", { ns: "web" }),
  commentFailed: (t) => t("feedback.commentFailed", { ns: "web" }),
  batchNoResponse: (t) => t("feedback.batchNoResponse", { ns: "web" }),
} satisfies Record<string, (t: TFunction<"web">) => string>

type Label = keyof typeof labels

// Sonner keeps the node after the caller unmounts. Translate inside the open notification.
function FeedbackLabel({ name }: { name: Label }) {
  const { t } = useTranslation("web")
  return labels[name](t)
}

function Failure({ error }: { error: unknown }) {
  const { t } = useTranslation()
  return serverText(t, failureOf(error))
}

export function toastTitle(name: Label) {
  return createElement(FeedbackLabel, { name })
}

export function batchNoResponse() {
  return createElement(FeedbackLabel, { name: "batchNoResponse" })
}

export function errorText(error: unknown) {
  return createElement(Failure, { error })
}
