import { useEffect, useState } from 'react'
import { Download, Smartphone, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const DISMISSED_KEY = 'voc-install-banner-dismissed'

export default function InstallBanner() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null)
  const [isIOS, setIsIOS] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
    setIsIOS(ios)
    setDismissed(standalone || localStorage.getItem(DISMISSED_KEY) === '1')

    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as InstallPromptEvent)
    }
    const onInstalled = () => {
      setPromptEvent(null)
      setDismissed(true)
      localStorage.setItem(DISMISSED_KEY, '1')
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  if (dismissed || (!promptEvent && !isIOS)) return null

  async function install() {
    if (!promptEvent) {
      setShowHelp(true)
      return
    }
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    setPromptEvent(null)
    if (choice.outcome === 'accepted') {
      setDismissed(true)
      localStorage.setItem(DISMISSED_KEY, '1')
    }
  }

  function close() {
    setDismissed(true)
    localStorage.setItem(DISMISSED_KEY, '1')
    setShowHelp(false)
  }

  return <>
    <aside className="install-banner" aria-label="Install VOC-Engine">
      <div className="install-banner-icon"><Smartphone size={19}/></div>
      <div className="install-banner-copy">
        <strong>Take VOC-Engine with you</strong>
        <span>Install the studio on your device for quick access.</span>
      </div>
      <button className="install-banner-action" onClick={install}>
        <Download size={15}/> {isIOS && !promptEvent ? 'How to install' : 'Install app'}
      </button>
      <button className="install-banner-close" onClick={close} aria-label="Dismiss install banner"><X size={17}/></button>
    </aside>
    {showHelp && <div className="install-help-backdrop" role="presentation" onClick={() => setShowHelp(false)}>
      <section className="install-help" role="dialog" aria-modal="true" aria-labelledby="install-help-title" onClick={event => event.stopPropagation()}>
        <button className="install-help-close" onClick={() => setShowHelp(false)} aria-label="Close install instructions"><X size={17}/></button>
        <div className="install-banner-icon"><Smartphone size={20}/></div>
        <h2 id="install-help-title">Install VOC-Engine on iPhone or iPad</h2>
        <ol>
          <li>Open this page in Safari.</li>
          <li>Tap the Share button.</li>
          <li>Choose <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</li>
        </ol>
        <p>VOC-Engine will appear on your Home Screen like an app.</p>
        <button className="install-help-done" onClick={() => setShowHelp(false)}>Got it</button>
      </section>
    </div>}
  </>
}
