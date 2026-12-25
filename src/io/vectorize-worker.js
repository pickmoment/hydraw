import { convertBitmap } from './vectorize.js'

self.onmessage = ({ data }) => {
  self.postMessage(convertBitmap(data))
}
