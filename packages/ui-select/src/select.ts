import { Schema } from "effect"
import { View } from "effect/ui"
import { Html } from "effect/ui/html"
import {
  Select as KitSelect,
  SelectEvents as KitSelectEvents,
  SelectProps as KitSelectProps
} from "effect/ui/kit"

export const SelectProps = KitSelectProps

export type SelectProps = typeof KitSelectProps.Type

export const SelectEvents = KitSelectEvents

export type SelectEvents = typeof KitSelectEvents.Type

export type SelectTriggerSize = "sm" | "default"

type DivElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"div">,
  HTMLDivElement,
  "div"
>

type SpanElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"span">,
  HTMLSpanElement,
  "span"
>

type ButtonElement<Msg, R> = Html.Element<
  Msg,
  R,
  Html.EventsOf<"button">,
  HTMLButtonElement,
  "button"
>

const ROUND_STROKE = "round" as const

const icon = (points: string) =>
  new Html.Element<never>("svg")
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": String(2),
      "stroke-linejoin": ROUND_STROKE,
      "stroke-linecap": ROUND_STROKE,
      "aria-hidden": "true"
    })
    .children(new Html.Element<never>("polyline").attr("points", points))

const checkIcon = () => icon("20 6 9 17 4 12")

const chevronDownIcon = () => icon("6 9 12 15 18 9")

const chevronUpIcon = () => icon("18 15 12 9 6 15")

const triggerIcon = (open: boolean) =>
  new Html.Element<never>("span")
    .class("review-desk-select-icon")
    .attrs({
      "aria-hidden": "true",
      "data-popup-open": open ? "" : undefined
    })
    .children(chevronDownIcon())

/**
 * The shared select of the web application and the Chrome extension. It wraps
 * the headless `Select` of `effect/ui/kit`, keeps the caller's `open`, `value`
 * and `items` in charge, forwards the kit's events, and adds the original
 * data slots, classes, trigger sizes, chevron and check icons, and defaults.
 */
export const Select = Html.component({
  name: "Select",
  props: SelectProps,
  model: Schema.Null,
  message: SelectEvents,
  events: SelectEvents
}).make({
  init: () => null,
  update: ($, message) => $.emit(message),
  parts: (p) => {
    const kitProps: SelectProps = {
      ...p.props,
      align: p.props.align ?? "center",
      alignOffset: p.props.alignOffset ?? 0,
      side: p.props.side ?? "bottom",
      sideOffset: p.props.sideOffset ?? 4,
      alignItemWithTrigger: p.props.alignItemWithTrigger ?? true
    }
    return p.child(KitSelect, {
      props: kitProps,
      onEmit: {
        RequestedOpen: (event) => event,
        RequestedClose: (event) => event,
        Picked: (event) => event,
        Settled: (event) => event
      },
      parts: (select) => {
        const open = select.open
        const alignItemWithTrigger = kitProps.alignItemWithTrigger !== false

        const triggerStyle = p.part(
          "button",
          (b, size: SelectTriggerSize) =>
            b
              .class("review-desk-select-trigger")
              .attrs({
                "data-slot": "select-trigger",
                "data-size": size
              })
              .forward((node) => node.children(triggerIcon(open)))
        )
        const trigger = View.wrapPart(
          select.trigger,
          <Msg, R>(options: {
            readonly element: ButtonElement<Msg, R>
            readonly size?: SelectTriggerSize | undefined
          }): ButtonElement<Msg, R> =>
            triggerStyle(
              select.trigger(options.element),
              options.size ?? "default"
            )
        )

        const valueStyle = p.part("span", (b) =>
          b
            .class("review-desk-select-value")
            .attr("data-slot", "select-value")
        )
        const value = View.wrapPart(
          select.value,
          <Msg, R>(element: SpanElement<Msg, R>): SpanElement<Msg, R> =>
            valueStyle(select.value(element))
        )

        const portalStyle = p.part("div", (b) =>
          b.class("review-desk-select-portal")
        )
        const portal = View.wrapPart(
          select.positioner,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            portalStyle(select.positioner(element))
        )

        const contentStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-content")
            .attrs({
              "data-slot": "select-content",
              "data-align-trigger": String(alignItemWithTrigger)
            })
        )
        const content = View.wrapPart(
          select.popup,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            contentStyle(select.popup(element))
        )

        const groupStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-group")
            .attr("data-slot", "select-group")
        )
        const group = View.wrapPart(
          select.group,
          <Msg, R>(options: {
            readonly element: DivElement<Msg, R>
            readonly group: string
          }): DivElement<Msg, R> => groupStyle(select.group(options))
        )

        const groupLabelStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-label")
            .attr("data-slot", "select-label")
        )
        const groupLabel = View.wrapPart(
          select.groupLabel,
          <Msg, R>(options: {
            readonly element: DivElement<Msg, R>
            readonly group: string
          }): DivElement<Msg, R> => groupLabelStyle(select.groupLabel(options))
        )

        const itemStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-item")
            .attr("data-slot", "select-item")
        )
        const item = View.wrapPart(
          select.item,
          <Msg, R>(options: {
            readonly element: DivElement<Msg, R>
            readonly value: string
          }): DivElement<Msg, R> => itemStyle(select.item(options))
        )

        const itemTextStyle = p.part("div", (b) =>
          b.class("review-desk-select-item-text")
        )
        const itemText = View.wrapPart(
          select.itemText,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            itemTextStyle(select.itemText(element))
        )

        const indicatorStyle = p.part("span", (b) =>
          b
            .class("review-desk-select-indicator")
            .children(checkIcon())
        )
        const itemIndicator = View.wrapPart(
          select.itemIndicator,
          <Msg, R>(options: {
            readonly element: SpanElement<Msg, R>
            readonly value: string
            readonly keepMounted?: boolean | undefined
          }): SpanElement<Msg, R> | undefined =>
            select.itemIndicator({
              element: indicatorStyle(options.element),
              value: options.value,
              keepMounted: options.keepMounted
            })
        )

        const separatorStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-separator")
            .attr("data-slot", "select-separator")
        )
        const separator = View.wrapPart(
          select.separator,
          <Msg, R>(element: DivElement<Msg, R>): DivElement<Msg, R> =>
            separatorStyle(select.separator(element))
        )

        const scrollUpStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-scroll-up-button")
            .attr("data-slot", "select-scroll-up-button")
            .children(chevronUpIcon())
        )
        const scrollUpButton = View.wrapPart(
          select.scrollUpArrow,
          <Msg, R>(options: {
            readonly element: DivElement<Msg, R>
            readonly keepMounted?: boolean | undefined
          }): DivElement<Msg, R> | undefined =>
            select.scrollUpArrow({
              element: scrollUpStyle(options.element),
              keepMounted: options.keepMounted
            })
        )

        const scrollDownStyle = p.part("div", (b) =>
          b
            .class("review-desk-select-scroll-down-button")
            .attr("data-slot", "select-scroll-down-button")
            .children(chevronDownIcon())
        )
        const scrollDownButton = View.wrapPart(
          select.scrollDownArrow,
          <Msg, R>(options: {
            readonly element: DivElement<Msg, R>
            readonly keepMounted?: boolean | undefined
          }): DivElement<Msg, R> | undefined =>
            select.scrollDownArrow({
              element: scrollDownStyle(options.element),
              keepMounted: options.keepMounted
            })
        )

        return {
          ...select,
          trigger,
          value,
          portal,
          content,
          group,
          groupLabel,
          item,
          itemText,
          itemIndicator,
          separator,
          scrollUpButton,
          scrollDownButton
        }
      }
    })
  }
})
