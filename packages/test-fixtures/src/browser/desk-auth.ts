import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { AuthorizeLabels } from "@easter-review-desk/screen-authorize/authorize"
import { SessionErrorLabels } from "@easter-review-desk/screen-session-error/session-error"
import { SignInLabels } from "@easter-review-desk/screen-sign-in/sign-in"
import type { TFunction } from "@easter-review-desk/translations/translations"
import { AccountLabels } from "@easter-review-desk/ui-account/account"
import { Schema } from "effect"

export const AuthenticationLabels = Schema.Struct({
  signIn: SignInLabels,
  consent: AuthorizeLabels,
  error: SessionErrorLabels,
  account: AccountLabels,
})

export function accountLabels(translate: TFunction<"web">): AccountLabels {
  return {
    open: translate("navigation.account.open"),
    title: translate("navigation.account.title"),
    revokeHint: translate("navigation.account.revokeHint"),
    keyName: translate("navigation.account.keyName"),
    create: translate("navigation.account.create"),
    created: translate("navigation.account.created"),
    copyHint: translate("navigation.account.copyHint"),
    failed: translate("navigation.account.failed"),
    revoke: translate("navigation.account.revoke"),
    signOut: translate("navigation.account.signOut"),
    close: translate("ui.close"),
  }
}

export async function authenticationLabels(language: Language): Promise<typeof AuthenticationLabels.Type> {
  const translate = (await createTranslations(language)).getFixedT(language, "web")
  return {
    signIn: {
      title: translate("signIn.title"),
      description: translate("signIn.description"),
      email: translate("signIn.email"),
      password: translate("signIn.password"),
      submit: translate("signIn.submit"),
      failure: {
        connection: translate("signIn.connection"),
        locked: translate("signIn.locked"),
        invalid: translate("signIn.invalid"),
        offline: translate("signIn.offline"),
      },
    },
    consent: {
      title: translate("consent.title"),
      confirm: translate("consent.confirm"),
      client: translate("consent.client"),
      redirect: translate("consent.redirect"),
      permissions: translate("consent.permissions"),
      offline: translate("consent.offline"),
      failed: translate("consent.failed"),
      reject: translate("consent.reject"),
      allow: translate("consent.allow"),
    },
    error: {
      title: translate("session.title"),
      description: translate("session.description"),
      retry: translate("session.retry"),
    },
    account: accountLabels(translate),
  }
}

export function consentRequest(search: URLSearchParams) {
  return {
    clientId: search.get("client_id"),
    redirectUri: search.get("redirect_uri"),
    offlineAccess: search.get("scope")?.split(" ").includes("offline_access") ?? false,
  }
}
