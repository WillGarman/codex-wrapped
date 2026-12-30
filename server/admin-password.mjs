import { scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

export const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }
const derive = promisify(scrypt)
export function configured(value) {
  return typeof value === 'string' && /^[a-f0-9]{32}:[a-f0-9]{64}$/.test(value)
}
export async function matches(password, verifier) {
  if (
    !configured(verifier) ||
    typeof password !== 'string' ||
    !/^[a-zA-Z0-9_-]{32}$/.test(password)
  )
    return false
  const [salt, expected] = verifier.split(':')
  const hash = await derive(password, Buffer.from(salt, 'hex'), 32, scryptOptions)
  return timingSafeEqual(hash, Buffer.from(expected, 'hex'))
}
