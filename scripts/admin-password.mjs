// Run locally. Only the salted verifier goes into Vercel.
import { randomBytes, scryptSync } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { scryptOptions } from '../server/admin-password.mjs'

const password = randomBytes(24).toString('base64url')
const salt = randomBytes(16)
const hash = scryptSync(password, salt, 32, scryptOptions)
const target = process.argv[2] || '.env.admin.local'
writeFileSync(target, password + '\n', { mode: 0o600, flag: 'wx' })
console.error('Saved the password to', target)
console.log('ADMIN_PASSWORD_HASH=' + salt.toString('hex') + ':' + hash.toString('hex'))
if (/^[a-f0-9]{32}$/.test(process.env.METRICS_EXCLUDE || '')) {
  console.log('METRICS_EXCLUDE=' + process.env.METRICS_EXCLUDE)
}
