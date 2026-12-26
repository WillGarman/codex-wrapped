import { createRoot } from 'react-dom/client'
import './base.css'
import { Viewer } from './Viewer'
import { normalize } from './report'

const root = document.getElementById('root')!
const home = () => location.assign('https://codexwrapped.com/')
try {
  const data = normalize(JSON.parse(document.getElementById('report')!.textContent!))
  document.title = data.year + ' · Codex Wrapped'
  createRoot(root).render(<Viewer recap={{ data, demo: false }} home={home} create={home} />)
} catch {
  root.textContent = 'This recap is incomplete. Run Codex Wrapped again to create a new one.'
}
