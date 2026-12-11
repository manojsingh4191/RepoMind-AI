import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
  ArrowRight, CheckCircle, Zap, Shield, Brain, Search, Code, Terminal,
  MousePointer, Database, Layers, LayoutDashboard
} from 'lucide-react'
import './Landing.css'

// ============================================================
// 3D Globe / Neural Constellation Component
// ============================================================
function Globe3D({ className = '' }) {
  const canvasRef = useRef(null)
  const animationRef = useRef(null)
  // Refs so the rAF render loop always reads the latest values (no stale closure)
  const mousePosRef = useRef({ x: 0, y: 0 })
  const hoverRef = useRef(false)

  useEffect(() => {
    try {
    const canvas = canvasRef.current
    if (!canvas) return

    const gl = canvas.getContext('webgl', { antialias: true, alpha: true })
    if (!gl) return

    // Set up canvas size
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      canvas.width = rect.width * dpr
      canvas.height = rect.height * dpr
      canvas.style.width = rect.width + 'px'
      canvas.style.height = rect.height + 'px'
      gl.viewport(0, 0, canvas.width, canvas.height)
    }
    resize()
    window.addEventListener('resize', resize)

    // Shaders (raw WebGL — matrices must be declared explicitly as uniforms)
    const vsSource = `
      attribute vec3 aPosition;
      attribute float aSize;
      attribute vec3 aColor;
      uniform float uTime;
      uniform vec2 uMouse;
      uniform float uHover;
      uniform mat4 projectionMatrix;
      uniform mat4 modelViewMatrix;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec3 pos = aPosition;
        // Subtle ambient rotation
        float rotY = uTime * 0.02 + uMouse.x * 0.3;
        float rotX = uMouse.y * 0.2;
        pos = vec3(
          pos.x * cos(rotY) - pos.z * sin(rotY),
          pos.y * cos(rotX) - pos.z * sin(rotX),
          pos.x * sin(rotY) + pos.z * cos(rotY)
        );
        // Subtle breathing animation
        float breathe = 1.0 + sin(uTime * 0.5) * 0.02;
        pos *= breathe;
        // Mouse attraction
        vec3 mouseDir = normalize(vec3(uMouse.x, -uMouse.y, 0.5));
        float dist = length(pos - mouseDir * 2.0);
        pos += mouseDir * (0.1 / (dist + 0.5)) * uHover;
        vec4 mvPosition = vec4(pos, 1.0);
        // Camera sits at z=4, so -mvPosition.z is ~2..6; scale to a few px per point
        gl_PointSize = aSize * (10.0 / max(-mvPosition.z, 1.0)) * (1.0 + uHover * 0.5);
        gl_Position = projectionMatrix * modelViewMatrix * mvPosition;
        vColor = aColor;
        vAlpha = clamp(0.6 + 0.4 * (1.0 - dist / 3.0) + uHover * 0.3, 0.0, 1.0);
      }
    `

    const fsSource = `
      precision mediump float;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float dist = length(gl_PointCoord - vec2(0.5));
        float alpha = smoothstep(0.5, 0.0, dist) * vAlpha;
        gl_FragColor = vec4(vColor, alpha);
      }
    `

    function createShader(gl, type, source) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error('Shader error:', gl.getShaderInfoLog(shader))
        gl.deleteShader(shader)
        return null
      }
      return shader
    }

    function createProgram(gl, vs, fs) {
      const program = gl.createProgram()
      gl.attachShader(program, vs)
      gl.attachShader(program, fs)
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.error('Program error:', gl.getProgramInfoLog(program))
        return null
      }
      return program
    }

    const vertexShader = createShader(gl, gl.VERTEX_SHADER, vsSource)
    const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fsSource)
    if (!vertexShader || !fragmentShader) return
    const program = createProgram(gl, vertexShader, fragmentShader)
    if (!program) return

    // Generate constellation data
    const NODE_COUNT = 130
    const CONNECTION_DISTANCE = 1.15
    const positions = new Float32Array(NODE_COUNT * 3)
    const sizes = new Float32Array(NODE_COUNT)
    const colors = new Float32Array(NODE_COUNT * 3)
    const nodes = []

    // Color palette: Blue (#58a6ff), Green (#3fb950), Purple (#a371f7), Orange (#f78166)
    const palette = [
      [0.345, 0.651, 0.988], // #58a6ff
      [0.247, 0.725, 0.314], // #3fb950
      [0.639, 0.443, 0.969], // #a371f7
      [0.969, 0.506, 0.400], // #f78166
    ]

    for (let i = 0; i < NODE_COUNT; i++) {
      // Spherical distribution with some clustering
      const phi = Math.acos(2 * Math.random() - 1)
      const theta = Math.random() * Math.PI * 2
      const radius = 2.0 + Math.random() * 1.2

      // Add some clustering - create "galaxies"
      const cluster = Math.floor(Math.random() * 4)
      const clusterOffset = [
        (cluster === 0 ? 0.5 : cluster === 1 ? -0.5 : 0) * 0.8,
        (cluster === 2 ? 0.5 : cluster === 3 ? -0.5 : 0) * 0.8,
        0
      ]

      const x = radius * Math.sin(phi) * Math.cos(theta) + clusterOffset[0]
      const y = radius * Math.sin(phi) * Math.sin(theta) + clusterOffset[1]
      const z = radius * Math.cos(phi) + clusterOffset[2]

      positions[i * 3] = x
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = z

      sizes[i] = 1.5 + Math.random() * 2.5

      const color = palette[Math.floor(Math.random() * palette.length)]
      colors[i * 3] = color[0]
      colors[i * 3 + 1] = color[1]
      colors[i * 3 + 2] = color[2]

      nodes.push({ x, y, z, color })
    }

    // Build connections (edges between nearby nodes)
    const connections = []
    for (let i = 0; i < NODE_COUNT; i++) {
      for (let j = i + 1; j < NODE_COUNT; j++) {
        const dx = nodes[i].x - nodes[j].x
        const dy = nodes[i].y - nodes[j].y
        const dz = nodes[i].z - nodes[j].z
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz)
        if (dist < CONNECTION_DISTANCE && Math.random() < 0.18) {
          connections.push(i, j)
        }
      }
    }

    const connectionCount = connections.length / 2

    // Buffers for nodes
    const posBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW)

    const sizeBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, sizeBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, sizes, gl.STATIC_DRAW)

    const colorBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW)

    // Buffer for connections (lines)
    const linePositions = new Float32Array(connectionCount * 2 * 3)
    const lineColors = new Float32Array(connectionCount * 2 * 3)
    const lineAlphas = new Float32Array(connectionCount * 2)

    for (let i = 0; i < connectionCount; i++) {
      const a = connections[i * 2]
      const b = connections[i * 2 + 1]
      linePositions[i * 6] = nodes[a].x
      linePositions[i * 6 + 1] = nodes[a].y
      linePositions[i * 6 + 2] = nodes[a].z
      linePositions[i * 6 + 3] = nodes[b].x
      linePositions[i * 6 + 4] = nodes[b].y
      linePositions[i * 6 + 5] = nodes[b].z

      // Gradient color along line
      const ca = nodes[a].color
      const cb = nodes[b].color
      lineColors[i * 6] = ca[0]
      lineColors[i * 6 + 1] = ca[1]
      lineColors[i * 6 + 2] = ca[2]
      lineColors[i * 6 + 3] = cb[0]
      lineColors[i * 6 + 4] = cb[1]
      lineColors[i * 6 + 5] = cb[2]

      lineAlphas[i * 2] = 0.07
      lineAlphas[i * 2 + 1] = 0.07
    }

    const linePosBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, linePosBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, linePositions, gl.STATIC_DRAW)

    const lineColorBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, lineColorBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, lineColors, gl.STATIC_DRAW)

    const lineAlphaBuffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, lineAlphaBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, lineAlphas, gl.STATIC_DRAW)

    // Uniform locations
    const uTime = gl.getUniformLocation(program, 'uTime')
    const uMouse = gl.getUniformLocation(program, 'uMouse')
    const uHover = gl.getUniformLocation(program, 'uHover')
    const projectionMatrix = gl.getUniformLocation(program, 'projectionMatrix')
    const modelViewMatrix = gl.getUniformLocation(program, 'modelViewMatrix')

    const aPosition = gl.getAttribLocation(program, 'aPosition')
    const aSize = gl.getAttribLocation(program, 'aSize')
    const aColor = gl.getAttribLocation(program, 'aColor')

    gl.enableVertexAttribArray(aPosition)
    gl.enableVertexAttribArray(aSize)
    gl.enableVertexAttribArray(aColor)

    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.DEPTH_TEST)
    gl.clearColor(0, 0, 0, 0)

    let startTime = performance.now()

    function render(time) {
      time = (time - startTime) * 0.001
      gl.clear(gl.COLOR_BUFFER_BIT)

      const aspect = canvas.width / canvas.height
      const fov = 45 * Math.PI / 180
      const near = 0.1
      const far = 100

      // Projection matrix
      const proj = new Float32Array(16)
      const f = 1.0 / Math.tan(fov / 2)
      proj[0] = f / aspect
      proj[5] = f
      proj[10] = (far + near) / (near - far)
      proj[11] = -1
      proj[14] = (2 * far * near) / (near - far)
      proj[15] = 0

      // Model-view matrix (camera at z=4)
      const mv = new Float32Array([
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, -4, 1
      ])

      gl.useProgram(program)
      gl.uniform1f(uTime, time)
      gl.uniform2f(uMouse, mousePosRef.current.x, mousePosRef.current.y)
      gl.uniform1f(uHover, hoverRef.current ? 1.0 : 0.0)
      gl.uniformMatrix4fv(projectionMatrix, false, proj)
      gl.uniformMatrix4fv(modelViewMatrix, false, mv)

      // Draw connection lines first
      // Disable aSize attribute since lines don't use point size
      gl.disableVertexAttribArray(aSize)
      gl.bindBuffer(gl.ARRAY_BUFFER, linePosBuffer)
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0)

      gl.bindBuffer(gl.ARRAY_BUFFER, lineColorBuffer)
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 0, 0)

      // lineAlphaBuffer is not used in this shader; alpha is packed in color w or handled via uniform
      gl.drawArrays(gl.LINES, 0, connectionCount * 2)

      // Draw nodes - re-enable aSize and bind node buffers
      gl.enableVertexAttribArray(aSize)
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer)
      gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0)

      gl.bindBuffer(gl.ARRAY_BUFFER, sizeBuffer)
      gl.vertexAttribPointer(aSize, 1, gl.FLOAT, false, 0, 0)

      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer)
      gl.vertexAttribPointer(aColor, 3, gl.FLOAT, false, 0, 0)

      gl.drawArrays(gl.POINTS, 0, NODE_COUNT)

      animationRef.current = requestAnimationFrame(render)
    }

    animationRef.current = requestAnimationFrame(render)

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current)
      window.removeEventListener('resize', resize)
      if (program) gl.deleteProgram(program)
      if (vertexShader) gl.deleteShader(vertexShader)
      if (fragmentShader) gl.deleteShader(fragmentShader)
      if (posBuffer) gl.deleteBuffer(posBuffer)
      if (sizeBuffer) gl.deleteBuffer(sizeBuffer)
      if (colorBuffer) gl.deleteBuffer(colorBuffer)
      if (linePosBuffer) gl.deleteBuffer(linePosBuffer)
      if (lineColorBuffer) gl.deleteBuffer(lineColorBuffer)
      if (lineAlphaBuffer) gl.deleteBuffer(lineAlphaBuffer)
    }
    } catch (err) {
      // Never let a WebGL failure take down the page
      console.warn('Globe3D disabled:', err)
    }
  }, [])

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    mousePosRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: ((e.clientY - rect.top) / rect.height) * 2 - 1
    }
  }

  const handleMouseLeave = () => {
    mousePosRef.current = { x: 0, y: 0 }
    hoverRef.current = false
  }

  return (
    <canvas
      ref={canvasRef}
      className={`globe-canvas ${className}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onMouseEnter={() => { hoverRef.current = true }}
      aria-label="Interactive neural constellation visualization"
      role="img"
    />
  )
}

// ============================================================
// Browser Mockup Preview Component
// ============================================================
function BrowserMockup() {
  const [activeTab, setActiveTab] = useState(0)
  const tabs = [
    { label: 'Ask Codebase', icon: Search, content: 'Search: "How does auth work?"\n\n🔍 Found 12 relevant files\n\n📁 src/auth/login.tsx\n📁 src/auth/register.tsx\n📁 src/middleware/auth.ts\n\n💡 Answer: The auth system uses JWT...' },
    { label: 'PR Review', icon: Code, content: 'PR #247 - AI Review Complete\n\n✅ 3 Issues Found\n⚠️ 1 Security Concern\n💡 5 Suggestions\n\n🔴 Critical: SQL injection risk in\n   src/api/users.ts:42\n\n🟡 Warning: Missing error handling\n   src/utils/db.ts:18' },
    { label: 'Architecture', icon: Layers, content: 'Architecture Audit Results\n\n🏗️ Tech Stack: React, Node, PostgreSQL\n📊 Code Quality: 87/100\n🔒 Security: 92/100\n⚡ Performance: 78/100\n\n📈 12 Recommendations\n🎯 3 High Priority' },
    { label: 'Code Explorer', icon: Database, content: 'src/\n├── components/\n│   ├── Button.tsx\n│   ├── Card.tsx\n│   └── Modal.tsx\n├── hooks/\n│   └── useAuth.ts\n├── pages/\n│   ├── Dashboard.tsx\n│   └── Login.tsx\n└── utils/\n    └── api.ts\n\n📄 247 files indexed' }
  ]

  return (
    <div className="browser-mockup" role="img" aria-label="RepoMind AI workspace preview showing Ask Codebase, PR Review, Architecture Audit, and Code Explorer tabs">
      <div className="browser-chrome">
        <div className="browser-dots">
          <span className="dot close" />
          <span className="dot minimize" />
          <span className="dot maximize" />
        </div>
        <div className="browser-url">repomind.ai/workspace</div>
        <div className="browser-tabs" role="tablist">
          {tabs.map((tab, i) => (
            <button
              key={i}
              role="tab"
              aria-selected={activeTab === i}
              aria-label={tab.label}
              className={`browser-tab ${activeTab === i ? 'active' : ''}`}
              onClick={() => setActiveTab(i)}
            >
              <tab.icon size={14} className="tab-icon" />
              <span className="tab-label">{tab.label}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="browser-content" role="tabpanel">
        <pre className="mockup-code"><code>{tabs[activeTab].content}</code></pre>
      </div>
      <div className="browser-status">
        <span className="status-indicator" />
        <span>Indexed • 247 files • 12.3k chunks</span>
        <span className="status-separator" />
        <span>Last sync: 2 min ago</span>
      </div>
    </div>
  )
}

// ============================================================
// Feature Card Component
// ============================================================
function FeatureCard({ icon: Icon, title, description, features, highlight, index }) {
  const cardRef = useRef(null)
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, visible: false })

  const handleMouseMove = (e) => {
    const rect = cardRef.current.getBoundingClientRect()
    setSpotlight({
      x: ((e.clientX - rect.left) / rect.width) * 100,
      y: ((e.clientY - rect.top) / rect.height) * 100,
      visible: true
    })
  }

  const handleMouseLeave = () => {
    setSpotlight(prev => ({ ...prev, visible: false }))
  }

  return (
    <article
      ref={cardRef}
      className="feature-card"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        '--spotlight-x': `${spotlight.x}%`,
        '--spotlight-y': `${spotlight.y}%`,
        '--spotlight-opacity': spotlight.visible ? 1 : 0,
        animationDelay: `${index * 100}ms`
      }}
    >
      <div className="spotlight" />
      <div className="card-border" />
      <div className="card-content">
        <div className="card-icon">
          <Icon size={24} />
        </div>
        {highlight && <span className="card-badge">{highlight}</span>}
        <h3 className="card-title">{title}</h3>
        <p className="card-description">{description}</p>
        <ul className="card-features">
          {features.map((feature, i) => (
            <li key={i}>
              <CheckCircle size={14} className="feature-check" />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>
    </article>
  )
}

// ============================================================
// Capability Highlight (static — real product capabilities, not
// fabricated usage metrics)
// ============================================================
function Capability({ value, label, icon: Icon }) {
  return (
    <div className="stat-item stat-item--cap">
      <div className="stat-icon">
        <Icon size={24} />
      </div>
      <div className="stat-value stat-value--text">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  )
}

// ============================================================
// Main Landing Page
// ============================================================
export default function Landing() {
  const { user, loginWithGitHub } = useAuth()
  const navigate = useNavigate()

  // Intersection Observer for scroll reveals — adds the `.revealed` class
  // directly to the element so the CSS transition actually plays.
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

  const handleGetStarted = () => {
    if (user) {
      navigate('/dashboard')
    } else {
      loginWithGitHub()
    }
  }

  const handleExploreDashboard = () => {
    if (user) {
      navigate('/dashboard')
    } else {
      navigate('/login?from=/dashboard')
    }
  }

  const features = [
    {
      icon: Search,
      title: 'Semantic Code Search',
      description: 'Ask questions in plain English. Our RAG engine understands your codebase semantics, not just keywords.',
      features: ['Natural language queries', 'Cross-file context awareness', 'Precise file references', 'Confidence scoring'],
      highlight: 'RAG Powered'
    },
    {
      icon: Code,
      title: 'Automated PR Reviews',
      description: 'AI reviews every pull request for bugs, security issues, performance problems, and style violations.',
      features: ['Security vulnerability detection', 'Performance bottleneck analysis', 'Code style enforcement', 'Actionable fix suggestions'],
      highlight: 'GitHub Native'
    },
    {
      icon: Shield,
      title: 'Architecture Audits',
      description: 'Comprehensive codebase health checks covering tech stack, security posture, and technical debt.',
      features: ['Tech stack visualization', 'Security posture scoring', 'Dependency risk analysis', 'Refactoring roadmap'],
      highlight: 'AI Powered'
    },
    {
      icon: Brain,
      title: 'Intelligent Code Fixes',
      description: 'Generate production-ready fixes for detected issues with full context awareness.',
      features: ['Automated bug fixes', 'Security patch generation', 'Performance optimizations', 'Test case creation'],
      highlight: 'Live'
    },
    {
      icon: Terminal,
      title: 'Interactive Code Explorer',
      description: 'VS Code-like file tree with AI-powered explanations, search, and inline documentation.',
      features: ['Fuzzy file search', 'AI file explanations', 'Complexity analysis', 'Dependency graphs'],
      highlight: 'Live'
    },
    {
      icon: Zap,
      title: 'Real-time Indexing',
      description: 'Incremental AST-based indexing keeps your code intelligence fresh with every push.',
      features: ['Git webhook integration', 'Incremental updates', 'Multi-language support', 'Zero config setup'],
      highlight: 'Automatic'
    }
  ]

  const capabilities = [
    { value: 'AST + RAG Semantic Indexing', label: 'How your code is understood', icon: Database },
    { value: 'Instant AI Explain & Fix', label: 'Right in the code explorer', icon: Brain },
    { value: 'Automated PR Security Checks', label: 'On every pull request', icon: Shield },
    { value: 'Full GitHub OAuth Sync', label: 'Connect in one click', icon: Zap },
  ]

  return (
    <div className="landing-page">
      {/* Global Sticky Glass Navbar */}
      <Navbar />

      <main>
        {/* Hero Section */}
        <section className="hero-section" id="hero" aria-labelledby="hero-title">
          <div className="hero-background">
            <div className="hero-gradient" />
            <div className="hero-grid" />
            <Globe3D className="hero-globe" />
          </div>

          <div className="hero-container">
            <div className="hero-content" data-reveal id="hero-content">
              <span className="hero-badge">
                <Zap size={14} className="badge-icon" />
                Powered by Google Gemini
              </span>
              <h1 id="hero-title" className="hero-title">
                AI-Powered Codebase Intelligence
                <br />
                <span className="hero-title-accent">That Actually Understands Your Code</span>
              </h1>
              <p className="hero-description">
                Semantic search, automated PR reviews, architecture audits, and intelligent code fixes.
                Built for developers who want to ship faster without sacrificing quality.
              </p>
              <div className="hero-ctas">
                <button className="btn btn-primary btn-lg" onClick={handleGetStarted}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
                  </svg>
                  Get Started with GitHub
                </button>
                <button className="btn btn-outline btn-lg" onClick={handleExploreDashboard}>
                  <LayoutDashboard size={18} />
                  Go to Dashboard
                </button>
                <Link to="/features" className="btn btn-outline btn-lg">
                  Explore Features
                  <ArrowRight size={18} />
                </Link>
              </div>
              <div className="hero-trust">
                <span className="trust-label">Built with modern tech</span>
                <div className="trust-logos" aria-label="Technology stack">
                  <span className="trust-logo">React</span>
                  <span className="trust-logo">Node.js</span>
                  <span className="trust-logo">MongoDB</span>
                  <span className="trust-logo">Redis</span>
                  <span className="trust-logo">Python</span>
                  <span className="trust-logo">GitHub API</span>
                </div>
              </div>
            </div>

            <div className="hero-visual" data-reveal id="hero-visual">
              <BrowserMockup />
            </div>
          </div>

          <div className="hero-scroll-indicator" aria-hidden="true">
            <MousePointer size={24} />
            <span>Scroll to explore</span>
          </div>
        </section>

        {/* Features Bento Grid */}
        <section className="features-section" id="features" aria-labelledby="features-title">
          <div className="section-header" data-reveal id="features-header">
            <span className="section-badge">Core Capabilities</span>
            <h2 id="features-title" className="section-title">Everything you need to understand <span className="text-accent">your codebase</span></h2>
            <p className="section-description">
              From semantic search to automated reviews, RepoMind AI gives you superpowers
              for every stage of the development lifecycle.
            </p>
          </div>

          <div className="features-grid" role="list">
            {features.map((feature, i) => (
              <FeatureCard
                key={feature.title}
                {...feature}
                index={i}
                role="listitem"
              />
            ))}
          </div>
        </section>

        {/* Solutions / Workflows */}
        <section className="solutions-section" id="solutions" aria-labelledby="solutions-title">
          <div className="section-header" data-reveal id="solutions-header">
            <span className="section-badge">Workflows</span>
            <h2 id="solutions-title" className="section-title">Built for how <span className="text-accent">you actually work</span></h2>
            <p className="section-description">
              Whether you're debugging a production issue, reviewing a teammate's PR,
              or planning a refactor — RepoMind AI fits your workflow.
            </p>
          </div>

          <div className="solutions-grid">
            <article className="solution-card solution-card--large" data-reveal>
              <div className="solution-content">
                <div className="solution-icon">
                  <Search size={28} />
                </div>
                <h3>Debug Production Issues in Minutes</h3>
                <p>Paste an error message or describe the symptom. RepoMind traces the call stack, identifies root causes, and shows you the exact files to fix.</p>
                <ul className="solution-features">
                  <li><CheckCircle size={16} /> Stack trace analysis</li>
                  <li><CheckCircle size={16} /> Related file discovery</li>
                  <li><CheckCircle size={16} /> Fix suggestion with code</li>
                </ul>
              </div>
              <div className="solution-visual">
                <div className="mock-terminal">
                  <div className="terminal-header">
                    <span className="terminal-dot red" /><span className="terminal-dot yellow" /><span className="terminal-dot green" />
                  </div>
                  <pre><code>{`$ repomind ask "Why is checkout failing?"

🔍 Searching codebase...
📁 Found: src/payment/stripe.ts:42
📁 Found: src/orders/checkout.ts:18
📁 Found: src/utils/validation.ts:95

💡 Root Cause: Stripe webhook signature
   verification fails when raw body is
   parsed by JSON middleware.

🔧 Fix: Move webhook route before
   body-parser in src/app.ts:12`}</code></pre>
                </div>
              </div>
            </article>

            <div className="solutions-grid-right">
              <article className="solution-card" data-reveal style={{ animationDelay: '100ms' }}>
                <div className="solution-icon small">
                  <Code size={20} />
                </div>
                <h3>Ship Better Code with AI PR Reviews</h3>
                <p>Every PR gets an automatic review covering security, performance, and maintainability. Reviewers focus on logic, not syntax.</p>
                <ul className="solution-features">
                  <li><CheckCircle size={16} /> Security scanning</li>
                  <li><CheckCircle size={16} /> Performance hints</li>
                  <li><CheckCircle size={16} /> Style enforcement</li>
                </ul>
              </article>

              <article className="solution-card" data-reveal style={{ animationDelay: '200ms' }}>
                <div className="solution-icon small">
                  <Layers size={20} />
                </div>
                <h3>Visualize Architecture Before Refactoring</h3>
                <p>Generate interactive architecture diagrams showing service boundaries, data flows, and coupling hotspots.</p>
                <ul className="solution-features">
                  <li><CheckCircle size={16} /> Dependency graphs</li>
                  <li><CheckCircle size={16} /> Coupling metrics</li>
                  <li><CheckCircle size={16} /> Refactor planning</li>
                </ul>
              </article>

              <article className="solution-card" data-reveal style={{ animationDelay: '300ms' }}>
                <div className="solution-icon small">
                  <Brain size={20} />
                </div>
                <h3>Onboard New Team Members Faster</h3>
                <p>New hires ask questions in plain English and get contextual answers with file references. No more "ask a senior" bottlenecks.</p>
                <ul className="solution-features">
                  <li><CheckCircle size={16} /> Natural language Q&A</li>
                  <li><CheckCircle size={16} /> Codebase walkthroughs</li>
                  <li><CheckCircle size={16} /> Interactive learning</li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Capability Highlights Band */}
        <section className="stats-section" aria-labelledby="stats-title" data-reveal id="stats-section">
          <h2 id="stats-title" className="sr-only">What RepoMind AI can do</h2>
          <div className="stats-grid">
            {capabilities.map(cap => (
              <Capability key={cap.value} {...cap} />
            ))}
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="cta-section" data-reveal id="cta-section">
          <div className="cta-card">
            <div className="cta-content">
              <h2>Ready to understand your codebase like never before?</h2>
              <p>Connect your GitHub account and start exploring repositories in seconds — Free for developers.</p>
            </div>
            <div className="cta-actions">
              <button className="btn btn-primary btn-lg" onClick={handleGetStarted}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
                </svg>
                Get Started with GitHub
              </button>
              <Link to="/contact" className="btn btn-outline btn-lg">
                Contact Developer
                <ArrowRight size={18} />
              </Link>
            </div>
            <div className="cta-trust">
              <span>GitHub OAuth only • No credit card required • Free for developers</span>
            </div>
          </div>
        </section>
      </main>


      {/* Shared site footer (same on every public page) */}
      <Footer />
    </div>
  )
}
