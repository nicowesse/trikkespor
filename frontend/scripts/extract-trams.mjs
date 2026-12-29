import { closeSync, openSync, readSync, writeFileSync } from 'node:fs'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { PMTiles } from 'pmtiles'

const [input, output] = process.argv.slice(2)
if (!input || !output) throw new Error('Usage: extract-trams.mjs <input.pmtiles> <output.geojson>')

const file = openSync(input, 'r')
const tiles = new PMTiles({
  getKey: () => input,
  getBytes: async (offset, length) => {
    const bytes = new Uint8Array(length)
    readSync(file, bytes, 0, length, offset)
    return { data: bytes.buffer }
  },
})

const { minLon, minLat, maxLon, maxLat, maxZoom: z } = await tiles.getHeader()
const size = 2 ** z
const tileX = (lon) => Math.floor(((lon + 180) / 360) * size)
const tileY = (lat) =>
  Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size)
const round = (n) => Math.round(n * 1e6) / 1e6

const coordinates = []
for (let x = tileX(minLon); x <= tileX(maxLon); x++) {
  for (let y = tileY(maxLat); y <= tileY(minLat); y++) {
    const tile = await tiles.getZxy(z, x, y)
    if (!tile) continue

    const roads = new VectorTile(new PbfReader(new Uint8Array(tile.data))).layers.roads
    for (let i = 0; i < (roads?.length ?? 0); i++) {
      const feature = roads.feature(i)
      if (feature.properties.kind_detail !== 'tram') continue

      const { geometry } = feature.toGeoJSON(x, y, z)
      const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
      coordinates.push(...lines.map((line) => line.map(([lon, lat]) => [round(lon), round(lat)])))
    }
  }
}
closeSync(file)

if (coordinates.length === 0) throw new Error(`No tram tracks found in ${input}`)
writeFileSync(
  output,
  JSON.stringify({
    type: 'Feature',
    properties: {},
    geometry: { type: 'MultiLineString', coordinates },
  }),
)
console.log(`${coordinates.length} lines written to ${output}`)
