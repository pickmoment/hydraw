import { vectorize } from './vectorize.js'

self.onmessage = ({ data: { pixels, colors, regions, minArea } }) => {
  self.postMessage(vectorize(pixels, colors, minArea, regions))
}
