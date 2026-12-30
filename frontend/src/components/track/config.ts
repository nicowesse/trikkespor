export const colors = {
  low: 'hsl(120 85% 55%)',
  high: 'hsl(0 80% 55%)',
  missing: 'hsl(220 10% 65%)',
  casing: 'hsl(0 0% 100%)',
  arrow: 'hsl(300 80% 20%)',
  label: 'hsl(220 60% 25%)',
  accelerating: 'hsl(120 85% 40%)',
  steady: 'hsl(50 90% 60%)',
  braking: 'hsl(0 80% 55%)',
  calm: 'hsl(220 15% 82%)',
  uneasy: 'hsl(45 95% 55%)',
  tram: 'hsl(200 70% 55%)',
  jolt: 'hsl(285 70% 45%)',
  sign: 'hsl(0 0% 100%)',
  signBorder: 'hsl(0 45% 58%)',
}

export const lineWidths = { min: 3, max: 12 }
// In m/s, like the data. The typical speed gets the middle line width
export const speeds = { typical: 20 / 3.6, top: 70 / 3.6 }
// The peak jerk (m/s³) and force (m/s²) that count as fully uncomfortable.
// The jerk limit is also HARD_JOLT in the backend's comfort.rs
export const discomfortLimits = { jerk: 0.8, force: 1.2 }
export const spline = {
  smoothing: 0.8,
  tension: 0,
}

export const slideDuration = 400 // Transition time for the line-snapping
export const snapping = { enabled: true, keepRight: true }
export const arrows = { minPush: 0.2, maxPush: 0.9, minSize: 0.3, maxSize: 0.8 }
// sameJolt is in ms, and matches SAME_JOLT in the backend's comfort.rs
export const jolts = { sameJolt: 3000, minRadius: lineWidths.min * 2.0, maxRadius: 12 }
// Sizes and distance from the line in pixels, spacing in metres
export const speedSigns = { spacing: 25, minKmh: 5, size: 20, textSize: 9, distance: 24 }

// The arrow and sign images are only drawn when the map loads, so hot reload would keep the old ones
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload())
