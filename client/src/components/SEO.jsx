import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * SEO/Head Manager Component
 * Sets document.title, meta tags, Open Graph, Twitter Card, canonical, JSON-LD per route
 */
const routeConfig = {
  '/': {
    title: 'RepoMind AI — AI-Powered Codebase Intelligence & Automated PR Reviewer',
    description: 'Understand any codebase instantly. Semantic code search, automated PR reviews, architecture audits, and AI-powered code fixes. Free for developers.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/login': {
    title: 'Sign In — RepoMind AI',
    description: 'Sign in to RepoMind AI with GitHub OAuth or email/password to access your dashboard and repositories.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/register': {
    title: 'Create Account — RepoMind AI',
    description: 'Create your RepoMind AI account to start exploring codebases with AI-powered search, reviews, and audits.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/dashboard': {
    title: 'Dashboard — RepoMind AI',
    description: 'Your RepoMind AI dashboard. Connect repositories, view indexing status, and access AI code intelligence tools.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/features': {
    title: 'Features — RepoMind AI',
    description: 'Explore RepoMind AI features: semantic code search (RAG), automated PR reviews, architecture audits, interactive code explorer with AI Explain & Fix, and real-time GitHub sync.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/solutions': {
    title: 'Solutions & Workflows — RepoMind AI',
    description: 'See how RepoMind AI fits your workflow: solo developers, open-source maintainers, engineering teams onboarding, and debugging/refactoring workflows.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/about': {
    title: 'About — RepoMind AI',
    description: 'Learn about RepoMind AI: our mission to make codebases understandable, our values, tech stack (Google Gemini, Tree-sitter, Pinecone, MongoDB, React), and the team behind it.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
  '/contact': {
    title: 'Contact & Support — RepoMind AI',
    description: 'Get in touch with the RepoMind AI team. Email support, security reporting, FAQ, and direct links to try the app.',
    ogType: 'website',
    ogImage: '/og-image.svg',
  },
}

function getRouteConfig(pathname) {
  // Handle workspace routes
  if (pathname.startsWith('/repos/')) {
    return {
      title: 'Repository Workspace — RepoMind AI',
      description: 'Explore this repository with AI-powered chat, PR reviews, architecture audits, and interactive code explorer.',
      ogType: 'website',
      ogImage: '/og-image.svg',
    }
  }

  return routeConfig[pathname] || routeConfig['/']
}

function getCanonicalUrl(pathname) {
  const baseUrl = 'https://repomind.ai'
  // Remove trailing slash except for root
  const cleanPath = pathname === '/' ? '/' : pathname.replace(/\/$/, '')
  return `${baseUrl}${cleanPath}`
}

function generateJsonLd(config, pathname) {
  const baseUrl = 'https://repomind.ai'
  const canonicalUrl = getCanonicalUrl(pathname)

  // Website/SoftwareApplication schema for public pages
  const isPublicPage = ['/', '/features', '/solutions', '/about', '/contact', '/login', '/register'].includes(pathname)

  if (isPublicPage) {
    return {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'RepoMind AI',
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Web',
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
        availability: 'https://schema.org/InStock',
      },
      description: config.description,
      url: canonicalUrl,
      screenshot: `${baseUrl}/og-image.svg`,
      publisher: {
        '@type': 'Organization',
        name: 'RepoMind AI',
        url: baseUrl,
      },
    }
  }

  // BreadcrumbList for nested pages
  if (pathname.startsWith('/repos/')) {
    const parts = pathname.split('/').filter(Boolean)
    return {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: baseUrl,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Dashboard',
          item: `${baseUrl}/dashboard`,
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Repository Workspace',
          item: canonicalUrl,
        },
      ],
    }
  }

  return null
}

export default function SEO() {
  const location = useLocation()
  const pathname = location.pathname
  const config = getRouteConfig(pathname)
  const canonicalUrl = getCanonicalUrl(pathname)
  const jsonLd = generateJsonLd(config, pathname)

  useEffect(() => {
    // Set document title
    document.title = config.title

    // Helper to set/update meta tags
    const setMeta = (name, content, property = false) => {
      const selector = property ? `meta[property="${name}"]` : `meta[name="${name}"]`
      let meta = document.querySelector(selector)
      if (!meta) {
        meta = document.createElement('meta')
        if (property) {
          meta.setAttribute('property', name)
        } else {
          meta.setAttribute('name', name)
        }
        document.head.appendChild(meta)
      }
      meta.setAttribute('content', content)
    }

    // Basic meta
    setMeta('description', config.description)
    setMeta('theme-color', '#0d1117')

    // Canonical
    let canonical = document.querySelector('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.setAttribute('rel', 'canonical')
      document.head.appendChild(canonical)
    }
    canonical.setAttribute('href', canonicalUrl)

    // Open Graph
    setMeta('og:title', config.title, true)
    setMeta('og:description', config.description, true)
    setMeta('og:type', config.ogType, true)
    setMeta('og:url', canonicalUrl, true)
    setMeta('og:site_name', 'RepoMind AI', true)
    setMeta('og:image', `${window.location.origin}${config.ogImage}`, true)

    // Twitter Card
    setMeta('twitter:card', 'summary_large_image')
    setMeta('twitter:title', config.title)
    setMeta('twitter:description', config.description)
    setMeta('twitter:image', `${window.location.origin}${config.ogImage}`)
    setMeta('twitter:site', '@repomind_ai')

    // JSON-LD Structured Data
    if (jsonLd) {
      let script = document.querySelector('script[type="application/ld+json"][data-seo]')
      if (!script) {
        script = document.createElement('script')
        script.setAttribute('type', 'application/ld+json')
        script.setAttribute('data-seo', 'true')
        document.head.appendChild(script)
      }
      script.textContent = JSON.stringify(jsonLd)
    }

    // Cleanup function to remove dynamic tags on unmount (optional)
    return () => {
      // Note: We don't remove tags on cleanup to avoid flicker during navigation
      // The next route's useEffect will overwrite them
    }
  }, [pathname, config, canonicalUrl, jsonLd])

  // This component renders nothing - it only manages <head>
  return null
}

/**
 * Breadcrumbs Component
 * Renders visible breadcrumb trail synced with BreadcrumbList schema
 */
export function Breadcrumbs({ className = '' }) {
  const location = useLocation()
  const pathname = location.pathname

  const crumbs = []
  const parts = pathname.split('/').filter(Boolean)

  // Always start with Home
  crumbs.push({ label: 'Home', href: '/', isActive: false })

  if (parts.length === 0) {
    // Root - just "Home" which is active
    crumbs[0].isActive = true
  } else {
    let accumulated = ''
    parts.forEach((part, index) => {
      accumulated += `/${part}`
      const isLast = index === parts.length - 1
      let label = part
        .replace(/-/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase())

      // Special handling for repo workspace
      if (accumulated.startsWith('/repos/')) {
        if (index === 0) {
          label = 'Dashboard'
          // Use /dashboard instead of /repos for the first segment
          accumulated = '/dashboard'
        } else if (index === 1) {
          label = 'Repositories'
        } else {
          label = 'Workspace'
        }
      }

      crumbs.push({ label, href: isLast ? null : accumulated, isActive: isLast })
    })
  }

  if (crumbs.length <= 1) return null

  return (
    <nav className={`breadcrumbs ${className}`} aria-label="Breadcrumb">
      <ol className="breadcrumbs-list">
        {crumbs.map((crumb, i) => (
          <li key={crumb.href || crumb.label} className="breadcrumbs-item">
            {i > 0 && <span className="breadcrumbs-separator" aria-hidden="true">/</span>}
            {crumb.isActive ? (
              <span className="breadcrumbs-current" aria-current="page">{crumb.label}</span>
            ) : (
              <a href={crumb.href} className="breadcrumbs-link">{crumb.label}</a>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}