import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { applyPortfolioContent, readPublishedContent } from './lib/portfolioContent.js'
import { watchFreshness } from './lib/freshness.js'

// A page left open across a release can ask for code that no longer exists. Reload once to pick
// up the new release; if it still fails, let the error surface instead of looping.
// Safari also cancels background downloads when someone leaves the page. That is not a failure, and
// reloading then would swallow their click.
let leftAt = -Infinity
window.addEventListener('beforeunload', () => { leftAt = performance.now() })
window.addEventListener('vite:preloadError', (event) => {
  if (performance.now() - leftAt < 5_000) return
  const key = 'ashvini-reloaded-at'
  try {
    if (Date.now() - Number(sessionStorage.getItem(key)) < 30_000) return
    sessionStorage.setItem(key, String(Date.now()))
  } catch { return }
  event.preventDefault()
  window.location.reload()
})

const published = readPublishedContent()
applyPortfolioContent(published)
// Apply published records before route modules compute layouts or choose a hero.
const [{ default: App }, { preloadRoute, warmRoutes }] = await Promise.all([import('./App.jsx'), import('./routes.js')])
// The server-rendered page stays up until this route can replace it in one step.
await preloadRoute(window.location.pathname).catch(() => {})
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
warmRoutes()
if (published) watchFreshness(published.revision)
