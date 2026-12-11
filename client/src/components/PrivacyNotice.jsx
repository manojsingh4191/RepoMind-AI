import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, X, Shield, Settings } from 'lucide-react'
import './PrivacyNotice.css'

const PREF_KEY = 'privacy-preference'
const PREF_VERSION = '1'

export default function PrivacyNotice() {
  const [showBanner, setShowBanner] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [choice, setChoice] = useState(null) // 'accepted' | 'declined' | 'essential'

  useEffect(() => {
    const stored = localStorage.getItem(PREF_KEY)
    if (stored) {
      try {
        const parsed = JSON.parse(stored)
        if (parsed.version === PREF_VERSION && parsed.choice) {
          setChoice(parsed.choice)
          if (parsed.choice === 'accepted') {
            loadAnalyticsScripts()
          }
          return
        }
      } catch {
        // Invalid stored data
      }
    }
    setShowBanner(true)
  }, [])

  const loadAnalyticsScripts = () => {
    if (window.__repomindAnalyticsLoaded) return
    window.__repomindAnalyticsLoaded = true
    console.log('[PrivacyNotice] Loading analytics scripts...')
  }

  const saveChoice = (choiceValue) => {
    const data = { version: PREF_VERSION, choice: choiceValue, timestamp: Date.now() }
    localStorage.setItem(PREF_KEY, JSON.stringify(data))
    setChoice(choiceValue)
    setShowBanner(false)
    if (choiceValue === 'accepted') {
      loadAnalyticsScripts()
    }
  }

  const handleAccept = () => saveChoice('accepted')
  const handleDecline = () => saveChoice('declined')
  const handleEssential = () => saveChoice('essential')

  if (!showBanner) return null

  return createPortal(
    <div className="pn-overlay" role="dialog" aria-modal="true" aria-labelledby="pn-title">
      <div className="pn-banner">
        <div className="pn-content">
          <div className="pn-icon">
            <Shield size={24} />
          </div>
          <div className="pn-text">
            <h3 id="pn-title">We value your privacy</h3>
            <p>
              We use cookies and similar technologies to enhance your experience, analyze site usage,
              and improve our services. By clicking "Accept All", you agree to our use of cookies.
              You can customize your preferences or decline non-essential cookies.
            </p>
          </div>
        </div>

        <details className="pn-details" open={showDetails}>
          <summary className="pn-summary" onClick={() => setShowDetails(!showDetails)}>
            <Settings size={16} />
            <span>Manage Preferences</span>
            <span className="pn-chevron">{showDetails ? '−' : '+'}</span>
          </summary>
          <div className="pn-categories">
            <div className="pn-category">
              <div className="pn-category-header">
                <span className="pn-category-name">Essential</span>
                <span className="pn-category-status required">Always Active</span>
              </div>
              <p className="pn-category-desc">
                Required for the website to function properly. These enable core functionality
                such as authentication, security, and session management. Cannot be disabled.
              </p>
            </div>
            <div className="pn-category">
              <div className="pn-category-header">
                <span className="pn-category-name">Analytics</span>
                <span className={`pn-category-status ${choice === 'accepted' ? 'active' : 'inactive'}`}>
                  {choice === 'accepted' ? 'Active' : 'Inactive'}
                </span>
              </div>
              <p className="pn-category-desc">
                Help us understand how visitors interact with our site by collecting anonymous
                usage statistics. This data helps us improve the product experience.
              </p>
            </div>
          </div>
        </details>

        <div className="pn-actions">
          <button
            className="btn btn-ghost pn-btn"
            onClick={handleEssential}
            aria-label="Accept only essential"
          >
            Essential Only
          </button>
          <button
            className="btn btn-secondary pn-btn"
            onClick={handleDecline}
            aria-label="Decline non-essential"
          >
            Decline All
          </button>
          <button
            className="btn btn-primary pn-btn"
            onClick={handleAccept}
            aria-label="Accept all"
          >
            <Check size={16} />
            Accept All
          </button>
        </div>

        <p className="pn-links">
          <a href="/contact" target="_blank" rel="noopener noreferrer">Privacy Policy</a> •
          <a href="/contact" target="_blank" rel="noopener noreferrer">Cookie Policy</a>
        </p>
      </div>
    </div>,
    document.body
  )
}