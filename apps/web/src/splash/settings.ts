import { config } from "@easter-review-desk/review-state/config"

// The build replaces this module with one constant per value, so the shipped script holds plain numbers and no decoder.
export const {
  seed, particleCount, plateCount, facetCount,
  frameCount, stepsPerFrame, contactSearchInterval, maximumStep, paperThickness, contactSearchReach, neighbourReach,
  paperStiffness, paperYield, creaseStiffness, creaseYield, creaseFlow, foldLimit,
  plateStiffness, plateBreakBend, plateRestSteps, damping, backWall,
  holdStarts, fingerCount, fingerGrip, squeeze, ballRadius, ballDepth, ballLift, ballPull,
  rumplePush, curlPush, curlCount, grabs, knuckles,
  releaseMs, lightFadeMs, playedFrames,
  hitSpot, hitSpeed, hitDent, launchSpin, reboundSpeed, reboundRise, reboundDrift, reboundSpin,
  bounceRestitution, bounceDepthGrowth, bounceCount, flightPace, shakeStrength, vanishSeconds, wallShadow, floorShadow,
} = config.splash
