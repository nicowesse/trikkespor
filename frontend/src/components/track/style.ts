import { layers, namedFlavor } from '@protomaps/basemaps'
import type { StyleSpecification } from 'maplibre-gl'

export const colors = {
  low: 'hsl(120 85% 55%)',
  high: 'hsl(0 80% 55%)',
  missing: 'hsl(220 10% 65%)',
  casing: 'hsl(0 0% 100%)',
}

export const lineWidths = { min: 3, max: 12 }
export const spline = {
  smoothing: 0.8,
  tension: 0,
}

const origin = window.location.origin
const hiddenLayers = ['pois']
const flavor = 'grayscale'

export const mapStyle: StyleSpecification = {
  version: 8,
  glyphs: `${origin}/map/fonts/{fontstack}/{range}.pbf`,
  sprite: `${origin}/map/sprites/v4/${flavor}`,
  sources: {
    protomaps: {
      type: 'vector',
      url: `pmtiles://${origin}/map/oslo.pmtiles`,
      attribution:
        '<a href="https://protomaps.com">Protomaps</a> © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  layers: layers('protomaps', namedFlavor(flavor), { lang: 'nb' }).filter(
    (l) => !hiddenLayers.includes(l.id),
  ),
}
