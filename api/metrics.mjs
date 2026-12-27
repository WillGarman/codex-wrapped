import { list, put } from '@vercel/blob'
import { metrics } from '../server/metrics.mjs'

export default {
  fetch(request) {
    return metrics(request, { list, put }, process.env)
  },
}
