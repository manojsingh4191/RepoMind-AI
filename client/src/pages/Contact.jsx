import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  Mail, MessageSquare, HelpCircle, CheckCircle, Shield,
  AlertCircle, Loader2, X, ChevronDown, ChevronUp, Send, LifeBuoy,
  LayoutDashboard, ArrowRight
} from 'lucide-react'
import './Contact.css'

// ============================================================
// Toast Notification
// ============================================================
function Toast({ message, type, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 5000)
    return () => clearTimeout(timer)
  }, [onClose])

  return (
    <div className={`toast toast-${type} animate-slide-down`} role="alert">
      <div className="toast-icon">
        {type === 'success' ? <CheckCircle size={20} /> : <AlertCircle size={20} />}
      </div>
      <span>{message}</span>
      <button className="toast-close" onClick={onClose} aria-label="Dismiss">
        <X size={16} />
      </button>
    </div>
  )
}

// ============================================================
// FAQ Item
// ============================================================
function FAQItem({ question, answer, index }) {
  const [open, setOpen] = useState(false)
  const contentRef = useRef(null)

  const toggle = () => {
    setOpen(!open)
  }

  return (
    <details className="faq-item" open={open}>
      <summary className="faq-question" onClick={toggle}>
        <span>{question}</span>
        <div className="faq-toggle">
          {open ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
        </div>
      </summary>
      <div className="faq-answer" ref={contentRef}>
        <p>{answer}</p>
      </div>
    </details>
  )
}

// ============================================================
// Support Channel Card
// ============================================================
function SupportChannel({ icon: Icon, title, description, cta, ctaLabel, primary = false, onClick }) {
  return (
    <article className={`support-channel ${primary ? 'primary' : ''}`}>
      <div className="channel-icon" style={{ background: primary ? 'var(--color-accent-muted)' : 'var(--color-canvas-subtle)' }}>
        <Icon size={24} style={{ color: primary ? 'var(--color-accent-fg)' : 'var(--color-fg-muted)' }} />
      </div>
      <div className="channel-content">
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
      {onClick && (
        <button className={`btn ${primary ? 'btn-primary' : 'btn-outline'}`} onClick={onClick}>
          {ctaLabel}
          <ArrowRight size={16} />
        </button>
      )}
      {!onClick && cta && (
        <a href={cta} className={`btn ${primary ? 'btn-primary' : 'btn-outline'}`} target="_blank" rel="noopener noreferrer">
          {ctaLabel}
          <ArrowRight size={16} />
        </a>
      )}
    </article>
  )
}

// ============================================================
// Main Contact Page
// ============================================================
export default function Contact() {
  const [activeTab, setActiveTab] = useState('contact')
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    company: '',
    subject: 'general',
    message: ''
  })
  const [errors, setErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState(null) // 'success' | 'error'
  const [toast, setToast] = useState(null)
  const formRef = useRef(null)

  // Scroll reveal — applies `.revealed` directly to observed elements
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('revealed')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold: 0.1, rootMargin: '0px 0px -50px 0px' }
    )
    document.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el))
    return () => observer.disconnect()
  }, [])

  const tabs = [
    { id: 'contact', label: 'Contact Us', icon: Mail },
    { id: 'support', label: 'Support', icon: LifeBuoy },
    { id: 'faq', label: 'FAQ', icon: HelpCircle }
  ]

  const subjects = [
    { value: 'general', label: 'General Inquiry' },
    { value: 'feedback', label: 'Feedback & Suggestions' },
    { value: 'technical', label: 'Technical Support' },
    { value: 'security', label: 'Security Report' },
    { value: 'other', label: 'Other' }
  ]

  const faqs = [
    {
      question: 'How does RepoMind AI index my codebase?',
      answer: 'When you connect a repository with GitHub OAuth, we clone it, parse every file into an AST with tree-sitter (JavaScript/TypeScript, Python, Go, Rust, Java, C++), split the code into chunks, generate vector embeddings with Google Gemini (gemini-embedding-001, 768 dimensions), and store them in Pinecone. Repositories, PRs, and chat history live in MongoDB, and indexing jobs run through a Redis + BullMQ queue. GitHub webhooks re-index only the changed files on every push.'
    },
    {
      question: 'Is my code sent to external LLMs?',
      answer: 'Yes — RepoMind AI uses the Google Gemini API, so the code chunks relevant to your question or review are sent to Google\'s API to generate answers. Only the retrieved snippets are sent, not your whole repo. Repositories themselves are accessed through your own GitHub OAuth token.'
    },
    {
      question: 'What languages are supported?',
      answer: 'Tree-sitter grammars cover JavaScript, TypeScript, Python, Go, Rust, Java, and C++. Files in other languages are still indexed as plain text chunks, so search and chat keep working across the whole repo.'
    },
    {
      question: 'How accurate are the AI code reviews?',
      answer: 'AI reviews can miss issues or produce false positives — treat them as a first pass, not the final word. Every finding is pinned to a file and line so you can verify it in seconds, and every answer shows a confidence score with its cited sources.'
    },
    {
      question: 'Can I use RepoMind on private repositories?',
      answer: 'Yes. You connect repositories through your own GitHub OAuth token, so RepoMind can access exactly what you can — including private repos. You can disconnect your GitHub account at any time from the Account Center (Connected Accounts tab).'
    },
    {
      question: 'What about large repositories?',
      answer: 'Indexing runs as a background job, so big repos just take longer — you can watch progress via the indexing status on the dashboard. The code explorer is built from the repo\'s git tree and supports search across all files, and you can trigger a manual re-index anytime from the repository settings.'
    },
    {
      question: 'How does pricing work?',
      answer: 'RepoMind AI is free for developers: connect your GitHub account and use every feature — semantic search, PR reviews, audits, and the code explorer — at no cost. There are no paid tiers and no credit card.'
    },
    {
      question: 'Can I disconnect or delete my account?',
      answer: 'Yes. Disconnect GitHub from the Account Center → Connected Accounts tab, or delete your whole account from the Account Center → Danger Zone tab (password confirmation required). Deleting your account removes your data from our database.'
    }
  ]

  const validateForm = () => {
    const newErrors = {}
    if (!formData.name.trim()) newErrors.name = 'Name is required'
    if (!formData.email.trim()) newErrors.email = 'Email is required'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) newErrors.email = 'Invalid email address'
    if (!formData.message.trim()) newErrors.message = 'Message is required'
    else if (formData.message.trim().length < 20) newErrors.message = 'Message must be at least 20 characters'
    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validateForm()) return

    setSubmitting(true)
    setSubmitStatus(null)

    // Open the user's email client with a pre-filled message — no fake backend
    const subjectMap = Object.fromEntries(subjects.map(s => [s.value, s.label]))
    const subject = `[RepoMind AI] ${subjectMap[formData.subject] || 'General Inquiry'} — ${formData.name}`
    const body = `Name: ${formData.name}\nEmail: ${formData.email}\n${formData.company ? `Company: ${formData.company}\n` : ''}\n${subjectMap[formData.subject] || 'General Inquiry'}\n\n${formData.message}`
    window.location.href = `mailto:support@repomind.ai?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`

    setSubmitting(false)
    setSubmitStatus('success')
    setFormData({ name: '', email: '', company: '', subject: 'general', message: '' })
    showToast('Opening your email client with the message pre-filled...', 'success')
  }

  const showToast = (message, type) => {
    setToast({ message, type })
    setTimeout(() => setToast(null), 5000)
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }))
    }
  }

  return (
    <div className="contact-page">
      <Navbar />
      {/* Page Header */}
      <header className="contact-hero" data-reveal id="contact-hero">
        <div className="hero-bg">
          <div className="hero-gradient" />
          <div className="hero-grid" />
        </div>
        <div className="hero-content">
          <span className="hero-badge">
            <MessageSquare size={14} />
            Get in Touch
          </span>
          <h1>We'd love to hear from you</h1>
          <p>
            Whether you have a question about features, need help with setup,
            or want to discuss a partnership — our team is here to help.
          </p>
        </div>
      </header>

      <main className="contact-main">
        {/* Tab Navigation */}
        <nav className="contact-tabs" role="tablist" aria-label="Contact options">
          {tabs.map(tab => (
            <button
              key={tab.id}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`${tab.id}-panel`}
              id={`${tab.id}-tab`}
              className={`contact-tab ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <tab.icon size={18} />
              <span>{tab.label}</span>
            </button>
          ))}
        </nav>

        {/* Contact Form Panel */}
        <div role="tabpanel" id="contact-panel" aria-labelledby="contact-tab" hidden={activeTab !== 'contact'}>
          <div className="contact-grid">
            <form className="contact-form" ref={formRef} onSubmit={handleSubmit} noValidate>
              <div className="form-row">
                <div className="form-group">
                  <label htmlFor="name">Name <span className="required">*</span></label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Your name"
                    className={errors.name ? 'error' : ''}
                    disabled={submitting}
                    autoComplete="name"
                  />
                  {errors.name && <span className="field-error">{errors.name}</span>}
                </div>
                <div className="form-group">
                  <label htmlFor="email">Email <span className="required">*</span></label>
                  <input
                    type="email"
                    id="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="you@company.com"
                    className={errors.email ? 'error' : ''}
                    disabled={submitting}
                    autoComplete="email"
                  />
                  {errors.email && <span className="field-error">{errors.email}</span>}
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="company">Company (optional)</label>
                <input
                  type="text"
                  id="company"
                  name="company"
                  value={formData.company}
                  onChange={handleChange}
                  placeholder="Company or organization"
                  disabled={submitting}
                  autoComplete="organization"
                />
              </div>

              <div className="form-group">
                <label htmlFor="subject">Subject <span className="required">*</span></label>
                <select
                  id="subject"
                  name="subject"
                  value={formData.subject}
                  onChange={handleChange}
                  className={errors.subject ? 'error' : ''}
                  disabled={submitting}
                >
                  {subjects.map(s => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="message">Message <span className="required">*</span></label>
                <textarea
                  id="message"
                  name="message"
                  value={formData.message}
                  onChange={handleChange}
                  placeholder="Tell us what you need help with..."
                  rows={6}
                  className={errors.message ? 'error' : ''}
                  disabled={submitting}
                />
                {errors.message && <span className="field-error">{errors.message}</span>}
                <span className="field-hint">Minimum 20 characters</span>
              </div>

              <div className="form-actions">
                <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 size={18} className="spin" />
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <Send size={18} />
                      <span>Send Message</span>
                    </>
                  )}
                </button>
                {submitStatus === 'success' && (
                  <span className="submit-success">
                    <CheckCircle size={18} />
                    Email client opened — just hit send!
                  </span>
                )}
                {submitStatus === 'error' && (
                  <span className="submit-error">
                    <AlertCircle size={18} />
                    Failed to send. Please try again.
                  </span>
                )}
              </div>
            </form>

            <aside className="contact-info">
              <h2>Other ways to reach us</h2>
              <p>Prefer a different channel? We're available everywhere developers hang out.</p>

              <div className="info-channels">
                <a href="mailto:support@repomind.ai" className="info-channel">
                  <div className="channel-icon email">
                    <Mail size={20} />
                  </div>
                  <div>
                    <h3>Email Support</h3>
                    <p>support@repomind.ai</p>
                    <span className="response-time">Usually replies within 24 hours</span>
                  </div>
                </a>

                <a href="mailto:security@repomind.ai" className="info-channel">
                  <div className="channel-icon github">
                    <Shield size={20} />
                  </div>
                  <div>
                    <h3>Security Reports</h3>
                    <p>security@repomind.ai</p>
                    <span className="response-time">Report vulnerabilities responsibly</span>
                  </div>
                </a>

                <Link to="/features" className="info-channel">
                  <div className="channel-icon docs">
                    <HelpCircle size={20} />
                  </div>
                  <div>
                    <h3>Feature Guides</h3>
                    <p>See search, PR reviews, audits & explorer in action</p>
                    <span className="response-time">Self-serve overview</span>
                  </div>
                </Link>

                <Link to="/dashboard" className="info-channel">
                  <div className="channel-icon docs">
                    <LayoutDashboard size={20} />
                  </div>
                  <div>
                    <h3>Open the App</h3>
                    <p>Connect GitHub and explore your repositories</p>
                    <span className="response-time">Free for developers</span>
                  </div>
                </Link>
              </div>

              <div className="office-hours">
                <h3>Response Times</h3>
                <p>We usually reply within 24 hours on weekdays.</p>
                <p className="timezone-note">Independent project — replies come from the developer directly</p>
              </div>
            </aside>
          </div>
        </div>

        {/* Support Panel */}
        <div role="tabpanel" id="support-panel" aria-labelledby="support-tab" hidden={activeTab !== 'support'}>
          <div className="support-grid">
            <SupportChannel
              icon={Mail}
              title="Email Support"
              description="Direct line to the developer for technical issues and questions."
              cta="mailto:support@repomind.ai"
              ctaLabel="Email Us"
              primary
            />
            <SupportChannel
              icon={Shield}
              title="Security Reports"
              description="Found a vulnerability? Report it responsibly via email."
              cta="mailto:security@repomind.ai"
              ctaLabel="Report Security Issue"
            />
            <SupportChannel
              icon={HelpCircle}
              title="FAQ"
              description="Quick answers about indexing, privacy, languages, and pricing."
              ctaLabel="Browse FAQ"
              onClick={() => setActiveTab('faq')}
            />
            <SupportChannel
              icon={LayoutDashboard}
              title="Try the App"
              description="Connect GitHub and explore your own repositories — free for developers."
              cta="/dashboard"
              ctaLabel="Open Dashboard"
            />
          </div>

          <div className="support-cta">
            <h2>Still stuck?</h2>
            <p>Send us a message with the details and we'll get back to you — usually within 24 hours.</p>
            <Link to="/contact" className="btn btn-primary" onClick={() => setActiveTab('contact')}>
              Contact Us
              <ArrowRight size={18} />
            </Link>
          </div>
        </div>

        {/* FAQ Panel */}
        <div role="tabpanel" id="faq-panel" aria-labelledby="faq-tab" hidden={activeTab !== 'faq'}>
          <div className="faq-container">
            <div className="faq-header">
              <h2>Frequently Asked Questions</h2>
              <p>Quick answers to common questions. Can't find what you're looking for?</p>
            </div>
            <div className="faq-list">
              {faqs.map((faq, i) => (
                <FAQItem key={i} {...faq} index={i} />
              ))}
            </div>
            <div className="faq-cta">
              <p>Still have questions?</p>
              <Link to="/contact" className="btn btn-primary" onClick={() => setActiveTab('contact')}>
                Contact Us
                <ArrowRight size={18} />
              </Link>
            </div>
          </div>
        </div>
      </main>

      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <Footer />
    </div>
  )
}