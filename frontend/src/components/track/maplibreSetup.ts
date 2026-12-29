import { addProtocol, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { Protocol } from 'pmtiles'

addProtocol('pmtiles', new Protocol().tile)
setWorkerUrl(workerUrl)
