const sourcePicture = document.getElementById("source-picture")
const interiorPicture = document.getElementById("interior-picture")
const cornerPicture = document.getElementById("corner-picture")
const sourceSize = document.getElementById("source-size")
const interiorSize = document.getElementById("interior-size")
const interiorState = document.getElementById("interior-state")
const cornerSize = document.getElementById("corner-size")
const cornerPixel = document.getElementById("corner-pixel")
const cornerState = document.getElementById("corner-state")

if (
  !(sourcePicture instanceof HTMLImageElement) ||
  !(interiorPicture instanceof HTMLImageElement) ||
  !(cornerPicture instanceof HTMLImageElement) ||
  !(sourceSize instanceof HTMLElement) ||
  !(interiorSize instanceof HTMLElement) ||
  !(interiorState instanceof HTMLElement) ||
  !(cornerSize instanceof HTMLElement) ||
  !(cornerPixel instanceof HTMLElement) ||
  !(cornerState instanceof HTMLElement)
) {
  throw new Error("hiányzó mérőelem")
}

function loadPicture(picture, source) {
  picture.src = source
  return picture.decode().then(() => picture)
}

function pixels(picture) {
  const canvas = document.createElement("canvas")
  canvas.width = picture.naturalWidth
  canvas.height = picture.naturalHeight
  const context = canvas.getContext("2d", { willReadFrequently: true })
  if (context === null) throw new Error("nincs vászon")
  context.drawImage(picture, 0, 0)
  return Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data)
}

function matches(actual, expected) {
  return actual.length === expected.length && actual.every((byte, index) => byte === expected[index])
}

// the spec hands the golden over, so the page holds no second copy of the fixture
window.measureCrops = async function (input) {
  const { golden, formula } = input
  const area = golden.area
  const areaQuery = `left=${area.left}&top=${area.top}&width=${area.width}&height=${area.height}`
  const [source, interior, corner] = await Promise.all([
    loadPicture(sourcePicture, "/source.png"),
    loadPicture(interiorPicture, `/crop?${areaQuery}`),
    loadPicture(cornerPicture, "/crop?left=399&top=299&width=1&height=1"),
  ])
  const sourcePixels = pixels(source)
  const interiorRgba = pixels(interior)
  const cornerRgba = pixels(corner)
  const cornerOffset = (299 * source.naturalWidth + 399) * 4
  const sourcePixel = sourcePixels.slice(cornerOffset, cornerOffset + 4)
  const interiorMatches = matches(interiorRgba, golden.rgba)
  const cornerMatchesSource = matches(cornerRgba, sourcePixel)
  const cornerMatchesFormula = matches(cornerRgba, formula)

  sourceSize.textContent = `${source.naturalWidth} × ${source.naturalHeight} képpont`
  interiorSize.textContent = `${interior.naturalWidth} × ${interior.naturalHeight} képpont`
  interiorState.textContent = interiorMatches ? "minden képpont egyezik az etalonnal" : "eltér az etalontól"
  cornerSize.textContent = `${corner.naturalWidth} × ${corner.naturalHeight} képpont`
  cornerPixel.textContent = `RGBA: ${cornerRgba.join(", ")}`
  cornerState.textContent = cornerMatchesSource && cornerMatchesFormula
    ? "egyezik a forrás (399, 299) képpontjával és a rácsképlettel"
    : "eltér a forrástól vagy a rácsképlettől"

  return {
    sourceWidth: source.naturalWidth,
    sourceHeight: source.naturalHeight,
    interiorWidth: interior.naturalWidth,
    interiorHeight: interior.naturalHeight,
    interiorRgba,
    cornerWidth: corner.naturalWidth,
    cornerHeight: corner.naturalHeight,
    cornerRgba,
    sourcePixel,
  }
}
