import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import {
  Field,
  FieldGroup,
  FieldLabel
} from "@easter-review-desk/ui-field/field"
import { Select } from "@easter-review-desk/ui-select/select"
import { ToggleGroup } from "@easter-review-desk/ui-toggle-group/toggle-group"

const ROOT_CLASS = "review-desk-theme-switcher"
const FIELD_CLASS = "review-desk-theme-switcher-field"
const MODES_CLASS = "review-desk-theme-switcher-modes"
const LANGUAGE_CLASS = "review-desk-theme-switcher-language"
const TRIGGER_CLASS = "review-desk-theme-switcher-language-trigger"

export const ThemeSwitcherMode = Schema.Literals([
  "light",
  "dark",
  "system"
])
export type ThemeSwitcherMode = typeof ThemeSwitcherMode.Type

export const ThemeSwitcherLanguageNames = Schema.Struct({
  hu: Schema.NonEmptyString,
  en: Schema.NonEmptyString
})
export type ThemeSwitcherLanguageNames =
  typeof ThemeSwitcherLanguageNames.Type

export const ThemeSwitcherLabels = Schema.Struct({
  mode: Schema.NonEmptyString,
  light: Schema.NonEmptyString,
  dark: Schema.NonEmptyString,
  system: Schema.NonEmptyString,
  language: Schema.NonEmptyString,
  languageNames: ThemeSwitcherLanguageNames
})
export type ThemeSwitcherLabels = typeof ThemeSwitcherLabels.Type

export const ThemeSwitcherProps = Schema.Struct({
  mode: ThemeSwitcherMode,
  language: Language,
  saving: Schema.Boolean,
  labels: ThemeSwitcherLabels
})
export type ThemeSwitcherProps = typeof ThemeSwitcherProps.Type

export const ThemeSwitcherEvents = UiSchema.TaggedEnum({
  RequestedModeChange: { mode: ThemeSwitcherMode },
  RequestedLanguageChange: { language: Language }
})
export type ThemeSwitcherEvents = typeof ThemeSwitcherEvents.Type

const ThemeSwitcherMessage = UiSchema.TaggedEnum({
  ToggledMode: { value: Schema.Array(Schema.String) },
  RequestedOpenLanguage: {},
  RequestedCloseLanguage: {},
  PickedLanguage: { value: Schema.String }
})

const modeValues = ThemeSwitcherMode.literals

const LANGUAGE_GROUP = "languages"
const MODE_LABEL_IDENTIFIER = "theme-mode-label"
const LANGUAGE_IDENTIFIER = "theme-language"

export const ThemeSwitcher = Html.component({
  name: "ThemeSwitcher",
  props: ThemeSwitcherProps,
  model: Schema.Struct({ languageOpen: Schema.Boolean }),
  message: ThemeSwitcherMessage,
  events: ThemeSwitcherEvents,
  restore: false
}).make({
  init: () => ({ languageOpen: false }),
  update: {
    ToggledMode: ($, { value }) => {
      const next = value[0]
      if (
        value.length !== 1 ||
        (next !== "light" && next !== "dark" && next !== "system")
      ) {
        return $.model
      }
      return next === $.props.mode
        ? $.model
        : $.emit(ThemeSwitcherEvents.RequestedModeChange({ mode: next }))
    },
    RequestedOpenLanguage: ($) => $.evolve({ languageOpen: true }),
    RequestedCloseLanguage: ($) => $.evolve({ languageOpen: false }),
    PickedLanguage: ($, { value }) => {
      if (value === "hu" || value === "en") {
        return value === $.props.language
          ? $.model
          : $.emit(
              ThemeSwitcherEvents.RequestedLanguageChange({
                language: value
              })
            )
      }
      return $.model
    }
  },
  view: (h, model) => {
    const { labels, language, mode, saving } = h.props
    const modeLabels: Record<ThemeSwitcherMode, string> = {
      light: labels.light,
      dark: labels.dark,
      system: labels.system
    }
    const items = Language.literals.map((value) => ({
      value,
      label: labels.languageNames[value]
    }))
    const modeLabelId = h.id(MODE_LABEL_IDENTIFIER)
    const languageId = h.id(LANGUAGE_IDENTIFIER)
    return FieldGroup(h)
      .class(ROOT_CLASS)
      .children(
        Field(h, { disabled: saving })
          .class(FIELD_CLASS)
          .children(
            FieldLabel(h)
              .attr("id", modeLabelId)
              .children(labels.mode),
            ToggleGroup(h, {
              props: {
                value: [mode],
                items: modeValues.map((value) => ({ value })),
                disabled: saving
              },
              onEmit: {
                Toggled: ({ value }) =>
                  ThemeSwitcherMessage.ToggledMode({ value })
              },
              view: (group) =>
                group
                  .root(
                    h.div
                      .class(MODES_CLASS)
                      .attr("aria-labelledby", modeLabelId)
                  )
                  .children(
                    modeValues.map((value) =>
                      group
                        .item({ element: h.button.attr("aria-label", modeLabels[value]), value })
                        .children(modeLabels[value])
                    )
                  )
            })
          ),
        Field(h, { disabled: saving })
          .class(FIELD_CLASS)
          .children(
            FieldLabel(h, { htmlFor: languageId }).children(labels.language),
            Select(h, {
              props: {
                id: languageId,
                open: model.languageOpen,
                items,
                value: language,
                disabled: saving
              },
              onEmit: {
                RequestedOpen: () =>
                  ThemeSwitcherMessage.RequestedOpenLanguage(),
                RequestedClose: () =>
                  ThemeSwitcherMessage.RequestedCloseLanguage(),
                Picked: ({ value }) =>
                  typeof value === "string"
                    ? ThemeSwitcherMessage.PickedLanguage({ value })
                    : undefined,
                Settled: () => undefined
              },
              view: (select) =>
                h.div
                  .class(LANGUAGE_CLASS)
                  .children(
                    select
                      .trigger({
                        element: h.button.class(
                          TRIGGER_CLASS
                        )
                      })
                      .children(select.value(h.span)),
                    select.portal(h.div).children(
                      select.content(h.div).children(
                        select.scrollUpButton({ element: h.div }),
                        select.list(h.div).children(
                          select
                            .group({
                              element: h.div,
                              group: LANGUAGE_GROUP
                            })
                            .children(
                              select
                                .groupLabel({
                                  element: h.div,
                                  group: LANGUAGE_GROUP
                                })
                                .attr("hidden", ""),
                              items.map((item) =>
                                select
                                  .item({
                                    element: h.div,
                                    value: item.value
                                  })
                                  .key(item.value)
                                  .children(
                                    select
                                      .itemText(h.div)
                                      .children(item.label),
                                    select.itemIndicator({
                                      element: h.span,
                                      value: item.value
                                    })
                                  )
                              )
                            )
                        ),
                        select.scrollDownButton({ element: h.div })
                      )
                    )
                  )
            })
          )
      )
  }
})
