# @easter-review-desk/ui-compare-slider

Both clients import the Effect UI component and its event schema from
`@easter-review-desk/ui-compare-slider/compare-slider`. Import the adjacent
`compare-slider.css` entry for the theme, grip, layers and translated labels.

Join the two images through the `before` and `after` slots. The optional
`handle` slot accepts additional content. The parent supplies the accessible
name, both labels and the image content. With `value`, listen for
`ValueChanged` to update the parent. Otherwise `defaultValue` starts the
local comparison at the chosen position or 50 percent.

Keep the image coordinate continuous from the left or top. Use Effect UI
pointer capture for dragging and the host measurement for dragging and
hover. A vertical comparison grows downwards. Only the keyboard uses
`step`, with ten steps for Shift and the Page keys. Home and End reach the
image boundaries. Test both orientations, controls, slots, clipping and
pointer cancellation with the Effect HTML test host. Keep browser APIs
and client-specific assets in the consumers.
