import { del, get, list, put } from '@vercel/blob'
import { admin } from '../server/admin.mjs'

export default {
  fetch(request) {
    return admin(request, { del, get, list, put }, process.env)
  },
}
