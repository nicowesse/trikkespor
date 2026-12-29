import { layers, namedFlavor } from '@protomaps/basemaps'
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

import type { Coordinate } from '../../../api'
import { colors } from '../config'

const origin = window.location.origin
const features = {
  labels: /label|^places_/,
  pois: /^pois$/,
  roadSigns: /^roads_(oneway|shields)$/,
  buildings: /^buildings$/,
  landuse: /^(landuse_|landcover$)/,
  rail: /^roads_rail$/,
  boundaries: /^boundaries/,
}
const hidden: (keyof typeof features)[] = ['labels', 'pois', 'roadSigns']
const flavor = 'white'

const baseLayers = layers('protomaps', namedFlavor(flavor), { lang: 'nb' }).filter(
  (l) => !hidden.some((feature) => features[feature].test(l.id)),
)

// Coordinate-bounds of Oslo
export const defaultBounds: [Coordinate, Coordinate] = [
  [10.65, 59.88],
  [10.85, 59.96],
]

const tramLayer: LayerSpecification = {
  id: 'tram-tracks',
  type: 'line',
  source: 'trams',
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: {
    'line-color': colors.tram,
    'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 14, 1.5, 18, 5],
  },
}

const tramStopLayers: LayerSpecification[] = [
  {
    id: 'tram-stops',
    type: 'circle',
    source: 'protomaps',
    'source-layer': 'pois',
    filter: ['==', ['get', 'kind'], 'tram_stop'],
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 15, 3, 18, 7],
      'circle-color': colors.casing,
      'circle-stroke-color': colors.tram,
      'circle-stroke-width': 2,
    },
  },
  {
    id: 'tram-stop-names',
    type: 'symbol',
    source: 'protomaps',
    'source-layer': 'pois',
    filter: ['==', ['get', 'kind'], 'tram_stop'],
    layout: {
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-offset': [0, 0.8],
      'text-anchor': 'top',
    },
    paint: {
      'text-color': colors.label,
      'text-halo-color': colors.casing,
      'text-halo-width': 1.5,
    },
  },
]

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
    trams: { type: 'geojson', data: `${origin}/map/trams.geojson` },
  },
  layers: [
    ...baseLayers.filter((l) => l.type !== 'symbol'),
    tramLayer,
    ...baseLayers.filter((l) => l.type === 'symbol'),
    ...tramStopLayers,
  ],
}

// The host must also be allowed by connect-src in the Caddyfile
export const satellite = {
  tiles: [
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  ],
  tileSize: 256,
  maxzoom: 19,
  attribution: 'Powered by Esri | Esri, Maxar, Earthstar Geographics, and the GIS User Community',
}
