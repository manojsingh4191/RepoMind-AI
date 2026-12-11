import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { api } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import { searchFiles, buildNestedTree } from '../utils/searchFiles'
import {
  ArrowLeft, Code, Brain, GitPullRequest, GitBranch, ExternalLink, Send, Loader2,
  Copy, AlertCircle, FileCode, Zap, MessageSquare,
  ChevronRight, RefreshCw, Trash2, Clock, CheckCircle,
  AlertTriangle, Shield, Lightbulb, Search, FolderOpen,
  BarChart, Layout, MessageCircle, Settings, X, File,
  GripVertical, GripHorizontal
} from 'lucide-react'
import './RepoWorkspace.css'

export default function RepoWorkspace() {
  const { repoId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { user } = useAuth()

  const [repo, setRepo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'chat')
  const [error, setError] = useState('')

  // Confirmation modals
  const [confirmState, setConfirmState] = useState(null)

  // Chat state
  const [messages, setMessages] = useState([])
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [suggestedPrompts] = useState([
    'Explain the architecture of this project',
    'Find potential security issues in the codebase',
    'How does authentication work in this project?',
    'Show me the main entry points and routing',
    'What are the key design patterns used here?',
    'Identify performance bottlenecks',
  ])

  // PRs state
  const [prs, setPrs] = useState([])
  const [prsLoading, setPrsLoading] = useState(false)
  const [reviewingPR, setReviewingPR] = useState(null)
  const [prReview, setPrReview] = useState(null)
  const [showPRReviewModal, setShowPRReviewModal] = useState(false)
  const [manualPRNumber, setManualPRNumber] = useState('')
  const [prReviewLoading, setPrReviewLoading] = useState(false)

  // Architecture Audit state
  const [audit, setAudit] = useState(null)
  const [auditLoading, setAuditLoading] = useState(false)
  const [showAuditModal, setShowAuditModal] = useState(false)
  const [auditError, setAuditError] = useState(null)
  const [auditRetryable, setAuditRetryable] = useState(false)

  // Code Explorer state
  const [fileTree, setFileTree] = useState([])
  const [fileTreeLoading, setFileTreeLoading] = useState(false)
  const [nestedTree, setNestedTree] = useState([])
  const [selectedFile, setSelectedFile] = useState(null)
  const [fileContent, setFileContent] = useState('')
  const [fileContentLoading, setFileContentLoading] = useState(false)
  const [fileExplanation, setFileExplanation] = useState(null)
  const [treeSearch, setTreeSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [expandedFolders, setExpandedFolders] = useState(new Set())
  const [treeError, setTreeError] = useState(null)
  const [copyFeedback, setCopyFeedback] = useState(null)
  const [fileFix, setFileFix] = useState(null)

  // AI bottom panel (Explain / Fix) state
  const [aiDrawerLoading, setAiDrawerLoading] = useState(false)

  // Client-side file cache for instant switching (keyed by repoId:filePath)
  const fileCacheRef = useRef({})

  // Ref to the code viewer element for scroll reset on file switch
  const codeViewerRef = useRef(null)

  // VS Code-style resizable split state
  const [sidebarWidth, setSidebarWidth] = useState(280)
  const [bottomPanelHeight, setBottomPanelHeight] = useState(280)
  const [bottomPanelOpen, setBottomPanelOpen] = useState(false)
  const [bottomPanelTab, setBottomPanelTab] = useState('explanation')
  const [isResizingSidebar, setIsResizingSidebar] = useState(false)
  const [isResizingBottomPanel, setIsResizingBottomPanel] = useState(false)

  // Ref on the whole workbench — used to compute sidebar width from pointer X
  const workbenchRef = useRef(null)

  // Ref for editor pane to measure height for bottom panel
  const editorPaneRef = useRef(null)

  // Fetch repository details
  const fetchRepo = useCallback(async () => {
    try {
      setLoading(true)
      const response = await api.get(`/repos/${repoId}`)
      setRepo(response.data.repository)
      // Load saved audit if it exists
      if (response.data.repository.latestAudit) {
        setAudit(response.data.repository.latestAudit)
      }
    } catch (err) {
      console.error('Failed to fetch repo:', err)
      if (err.response?.status === 404) {
        navigate('/dashboard')
      }
      setError('Failed to load repository')
    } finally {
      setLoading(false)
    }
  }, [repoId, navigate])

  // Load chat history on mount
  const loadChatHistory = useCallback(async () => {
    try {
      const response = await api.get(`/repos/${repoId}/chat?limit=100`)
      const history = response.data.messages || []
      setMessages(history)
    } catch (err) {
      console.error('Failed to load chat history:', err)
    }
  }, [repoId])

  useEffect(() => {
    fetchRepo()
  }, [fetchRepo])

  useEffect(() => {
    if (repo) {
      loadChatHistory()
    }
  }, [repo, loadChatHistory])

  // Sync activeTab with URL search params
  useEffect(() => {
    const tab = searchParams.get('tab')
    if (tab && tab !== activeTab) {
      setActiveTab(tab)
    }
  }, [searchParams])

  // Auto-fetch file tree when Code Explorer tab becomes active
  useEffect(() => {
    if (activeTab === 'explorer' && fileTree.length === 0 && nestedTree.length === 0) {
      loadFileTree()
    }
  }, [activeTab, fileTree.length, nestedTree.length])

  const updateTab = (tab) => {
    setActiveTab(tab)
    setSearchParams({ tab }, { replace: true })
  }

  // Re-index the repository (Settings tab)
  const handleReindex = async (repo) => {
    try {
      await api.post(`/repos/${repo.id}/reindex`)
      await fetchRepo()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to trigger re-index')
    }
  }

  // Disconnect the repository (Settings tab, danger zone)
  const handleDisconnectRepo = (repoId) => {
    setConfirmState({
      type: 'danger',
      title: 'Disconnect Repository',
      message: 'Are you sure you want to disconnect this repository? This cannot be undone.',
      variant: 'danger',
      confirmText: 'Disconnect',
      onConfirm: async () => {
        try {
          await api.delete(`/repos/${repoId}`)
          navigate('/dashboard')
        } catch (err) {
          setError(err.response?.data?.message || 'Failed to disconnect repository')
        }
      },
    })
  }

  // Clear chat history
  const clearChatHistory = () => {
    setConfirmState({
      type: 'confirm',
      title: 'Clear Chat History',
      message: 'Are you sure you want to clear the chat history? This cannot be undone.',
      onConfirm: async () => {
        try {
          await api.delete(`/repos/${repoId}/chat`)
          setMessages([])
        } catch (err) {
          console.error('Failed to clear chat history:', err)
          setError('Failed to clear chat history')
        }
      },
    })
  }

  // Chat functions
  const sendMessage = async () => {
    if (!chatInput.trim() || chatLoading) return

    const userMessage = chatInput.trim()
    setChatInput('')
    setChatLoading(true)

    // Add user message immediately
    const newUserMessage = {
      id: Date.now(),
      role: 'user',
      content: userMessage,
      timestamp: new Date().toISOString(),
    }
    setMessages(prev => [...prev, newUserMessage])

    try {
      const response = await api.post(`/repos/${repoId}/ask`, { question: userMessage })
      const aiMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: response.data.answer,
        sources: response.data.sources,
        confidence: response.data.confidence,
        timestamp: new Date().toISOString(),
      }
      setMessages(prev => [...prev, aiMessage])
    } catch (err) {
      const errorMessage = {
        id: Date.now() + 1,
        role: 'assistant',
        content: `Sorry, I couldn't answer that. ${err.response?.data?.message || 'Please try again.'}`,
        isError: true,
        timestamp: new Date().toISOString(),
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setChatLoading(false)
    }
  }

  const handleSuggestedPrompt = (prompt) => {
    setChatInput(prompt)
    sendMessage()
  }

  const copyToClipboard = async (text) => {
    await navigator.clipboard.writeText(text)
  }

  // PR functions
  const fetchPRs = async () => {
    if (!repo) return
    setPrsLoading(true)
    try {
      const response = await api.get(`/repos/${repoId}/prs?state=all&per_page=50`)
      setPrs(response.data.pullRequests || [])
    } catch (err) {
      console.error('Failed to fetch PRs:', err)
    } finally {
      setPrsLoading(false)
    }
  }

  const triggerPRReview = async (prNumber) => {
    setReviewingPR(prNumber)
    try {
      const response = await api.post(`/repos/${repoId}/review-pr`, { prNumber })
      setReviewingPR(null)
      pollPRReview(prNumber)
    } catch (err) {
      setReviewingPR(null)
      alert(err.response?.data?.message || 'Failed to trigger review')
    }
  }

  const pollPRReview = async (prNumber) => {
    const maxAttempts = 60
    let attempts = 0

    const poll = async () => {
      if (attempts >= maxAttempts) return
      attempts++

      try {
        const response = await api.get(`/repos/${repoId}/prs/${prNumber}/review`)
        const prData = response.data

        if (prData.aiReviewStatus === 'completed' || prData.aiReviewStatus === 'failed') {
          setPrReview(prData)
          setShowPRReviewModal(true)
          await fetchPRs()
          return
        }

        setTimeout(poll, 5000)
      } catch (err) {
        console.error('Polling error:', err)
        setTimeout(poll, 10000)
      }
    }

    poll()
  }

  const handleManualPRReview = async () => {
    const prNum = parseInt(manualPRNumber, 10)
    if (isNaN(prNum)) return
    setManualPRNumber('')
    await triggerPRReview(prNum)
  }

  const copyReviewToClipboard = () => {
    if (!prReview) return
    const text = `## AI Code Review for PR #${prReview.number}

**Summary:** ${prReview.aiReviewSummary}

**Status:** ${prReview.aiReviewStatus}

**Issues Found:** ${prReview.aiReviewDetails?.issues?.length || 0}

${prReview.aiReviewDetails?.issues?.map(issue => `- [${issue.severity.toUpperCase()}] ${issue.title} (${issue.file}:${issue.line})`).join('\n') || 'No issues found'}`
    navigator.clipboard.writeText(text)
  }

  // Architecture Audit functions
  const runAudit = async () => {
    setAuditLoading(true)
    setAuditError(null)
    setAuditRetryable(false)
    try {
      const response = await api.post(`/repos/${repoId}/audit`)
      setAudit(response.data.audit)
      setShowAuditModal(true)
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.retryable || errData?.code === 'AI_SERVICE_UNAVAILABLE') {
        setAuditError(errData?.message || 'The AI service is temporarily overloaded. Please try again in a moment.')
        setAuditRetryable(true)
      } else {
        setAuditError(errData?.message || 'Failed to run audit')
        setAuditRetryable(false)
      }
    } finally {
      setAuditLoading(false)
    }
  }

  // Code Explorer functions
  const loadFileTree = async () => {
    setFileTreeLoading(true)
    try {
      const response = await api.get(`/repos/${repoId}/tree`)
      const flatTree = response.data.tree || []
      setFileTree(flatTree)
      // Build nested folder tree
      const nested = buildNestedTree(flatTree)
      setNestedTree(nested)
      // Auto-expand root level
      setExpandedFolders(new Set(['']))
      // Clear any previous search
      setTreeSearch('')
      setSearchResults([])
      // Clear file cache on manual tree refresh so users get fresh content
      fileCacheRef.current = {}
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to load file tree'
      setTreeError(msg)
      console.error('Failed to load file tree:', err)
    } finally {
      setFileTreeLoading(false)
    }
  }

  const toggleFolder = (path) => {
    setExpandedFolders(prev => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  const handleTreeSearch = (e) => {
    const value = e.target.value
    setTreeSearch(value)
    if (!value || !value.trim()) {
      setSearchResults([])
      return
    }
    const { results, expandedPaths } = searchFiles(nestedTree, value)
    setSearchResults(results)
    // Auto-expand all matching parent folders
    setExpandedFolders(prev => new Set([...prev, ...expandedPaths]))
  }

  const clearSearch = () => {
    setTreeSearch('')
    setSearchResults([])
  }

  const loadFileContent = async (file) => {
    if (file.type !== 'blob') return
    const cacheKey = `${repoId}:${file.path}`

    // Instant render from client cache (0ms) if available
    if (fileCacheRef.current[cacheKey]) {
      setSelectedFile(file)
      setFileContent(fileCacheRef.current[cacheKey])
      setFileExplanation(null)
      setCopyFeedback(null)
      setFileContentLoading(false)
      // Reset scroll to top-left for cached file too
      if (codeViewerRef.current) {
        codeViewerRef.current.scrollTop = 0
        codeViewerRef.current.scrollLeft = 0
      }
      return
    }

    // Immediately highlight the clicked file and update breadcrumb (UI feels instant)
    setSelectedFile(file)
    setFileContentLoading(true)
    setFileExplanation(null)
    setCopyFeedback(null)
    try {
      const response = await api.get(`/repos/${repoId}/file?path=${encodeURIComponent(file.path)}`)
      setFileContent(response.data.content)
      // Store in cache for instant future switching
      fileCacheRef.current[cacheKey] = response.data.content
    } catch (err) {
      setFileContent('Error loading file: ' + err.message)
    } finally {
      setFileContentLoading(false)
      // Reset scroll to top-left after loading
      if (codeViewerRef.current) {
        codeViewerRef.current.scrollTop = 0
        codeViewerRef.current.scrollLeft = 0
      }
    }
  }

  const copyCode = async () => {
    if (!fileContent) return
    await navigator.clipboard.writeText(fileContent)
    setCopyFeedback('Copied!')
    setTimeout(() => setCopyFeedback(null), 1500)
  }

  const getBreadcrumbs = (filePath) => {
    const parts = filePath.split('/')
    const crumbs = []
    let acc = ''
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part
      crumbs.push({ name: part, path: acc })
    }
    return crumbs
  }

  const explainFile = async () => {
    if (!selectedFile || !fileContent) return
    setBottomPanelTab('explanation')
    setBottomPanelOpen(true)
    setAiDrawerLoading(true)
    try {
      const response = await api.post(`/repos/${repoId}/explain-file`, {
        filePath: selectedFile.path,
        content: fileContent,
      })
      setFileExplanation(response.data.explanation)
    } catch (err) {
      console.error('Failed to explain file:', err)
    } finally {
      setAiDrawerLoading(false)
    }
  }

  // Generate fixed code for a file
  const generateFix = async () => {
    if (!selectedFile || !fileContent) return
    setBottomPanelTab('fix')
    setBottomPanelOpen(true)
    setAiDrawerLoading(true)
    try {
      const response = await api.post(`/repos/${repoId}/fix-code`, {
        filePath: selectedFile.path,
        content: fileContent,
        issue: 'Fix potential bugs, improve error handling, and optimize code quality',
      })
      setFileFix(response.data.fixedCode)
    } catch (err) {
      console.error('Failed to generate fix:', err)
      setError('Failed to generate fixed code')
    } finally {
      setAiDrawerLoading(false)
    }
  }

  // VS Code-style sidebar resize: pointerdown on the divider starts the drag,
  // window-level pointermove/pointerup drive it and always release the cursor.
  const startSidebarResize = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsResizingSidebar(true)
  }, [])

  useEffect(() => {
    if (!isResizingSidebar) return

    const onMove = (e) => {
      const rect = workbenchRef.current?.getBoundingClientRect()
      if (!rect) return
      const maxWidth = Math.max(200, rect.width * 0.6)
      setSidebarWidth(Math.max(200, Math.min(maxWidth, e.clientX - rect.left)))
    }
    const onUp = () => setIsResizingSidebar(false)

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [isResizingSidebar])

  // VS Code-style bottom panel (Explain/Fix) vertical resize
  const startBottomPanelResize = useCallback((e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsResizingBottomPanel(true)
  }, [])

  useEffect(() => {
    if (!isResizingBottomPanel) return

    const onMove = (e) => {
      const rect = editorPaneRef.current?.getBoundingClientRect()
      if (!rect) return
      const maxHeight = Math.max(160, rect.height * 0.8)
      setBottomPanelHeight(Math.max(160, Math.min(maxHeight, rect.bottom - e.clientY)))
    }
    const onUp = () => setIsResizingBottomPanel(false)

    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [isResizingBottomPanel])

  const copyExplanationToClipboard = () => {
    if (!fileExplanation) return
    const text = `## AI Explanation for ${selectedFile?.path}

**Purpose:** ${fileExplanation.purpose}

**Key Components:**
${fileExplanation.keyComponents?.map(c => `- ${c}`).join('\n') || 'None'}

**Complexity:** ${fileExplanation.complexity?.level} (${fileExplanation.complexity?.score} / 10)
Factors: ${fileExplanation.complexity?.factors?.join(', ') || 'None'}

**Dependencies:**
${fileExplanation.dependencies?.map(d => `- ${d}`).join('\n') || 'None'}

**Potential Issues:**
${fileExplanation.potentialIssues?.map(i => `- [${i.severity}] ${i.description} (${i.location})`).join('\n') || 'None'}

**Refactoring Suggestions:**
${fileExplanation.refactoringSuggestions?.map(s => `- ${s.title}: ${s.description}`).join('\n') || 'None'}

**Summary:** ${fileExplanation.summary}
`
    navigator.clipboard.writeText(text)
  }

  // Escape HTML so AI/code content can't inject markup
  const escapeHtml = (str) =>
    str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

  // Parse inline markdown (bold, italic, code, links) - returns array of React nodes
  const parseInlineMarkdown = (text) => {
    if (!text) return []
    // Split by inline patterns but keep delimiters
    // Order matters: code first (to protect content), then bold/italic, then links
    const parts = text.split(/(`[^`]+`)|(\*\*[^*]+?\*\*)|(\*[^*]+\*)|(__[^_]+?__)|(_[^_]+_)|(\[([^\]]+)\]\(([^)]+)\))/g)
    return parts.filter(Boolean).map((part, i) => {
      if (part.startsWith('`') && part.endsWith('`')) {
        // Inline code
        return <code key={i} className="inline-code">{escapeHtml(part.slice(1, -1))}</code>
      }
      if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
        // Bold
        return <strong key={i}>{parseInlineMarkdown(part.slice(2, -2))}</strong>
      }
      if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
        // Italic
        return <em key={i}>{parseInlineMarkdown(part.slice(1, -1))}</em>
      }
      // Links: [text](url)
      const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch) {
        return (
          <a key={i} href={linkMatch[2]} target="_blank" rel="noopener noreferrer" className="markdown-link">
            {parseInlineMarkdown(linkMatch[1])}
          </a>
        )
      }
      // Plain text - preserve line breaks
      return <span key={i}>{escapeHtml(part).replace(/\n/g, '<br/>')}</span>
    })
  }

  // Main markdown renderer supporting headings, lists, code blocks, blockquotes, etc.
  const renderMarkdown = (text) => {
    if (!text) return <span />
    const lines = text.split('\n')
    const blocks = []
    let i = 0

    while (i < lines.length) {
      const line = lines[i]

      // Code blocks
      if (line.startsWith('```')) {
        const lang = line.slice(3).trim()
        const codeLines = []
        i++
        while (i < lines.length && !lines[i].startsWith('```')) {
          codeLines.push(lines[i])
          i++
        }
        i++ // skip closing ```
        blocks.push(
          <div key={blocks.length} className="markdown-code-block">
            <div className="markdown-code-header">
              <span className="markdown-code-lang">{lang || 'text'}</span>
              <button
                className="markdown-copy-btn"
                onClick={() => navigator.clipboard.writeText(codeLines.join('\n'))}
              >
                <Copy size={12} />
                <span>Copy</span>
              </button>
            </div>
            <pre className="markdown-code-pre"><code>{codeLines.join('\n')}</code></pre>
          </div>
        )
        continue
      }

      // Headings
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/)
      if (headingMatch) {
        const level = headingMatch[1].length
        const content = headingMatch[2]
        const Tag = `h${level}`
        blocks.push(<Tag key={blocks.length} className="markdown-heading">{parseInlineMarkdown(content)}</Tag>)
        i++
        continue
      }

      // Blockquotes
      if (line.startsWith('>')) {
        const quoteLines = []
        while (i < lines.length && lines[i].startsWith('>')) {
          quoteLines.push(lines[i].slice(1).trimStart())
          i++
        }
        blocks.push(
          <blockquote key={blocks.length} className="markdown-blockquote">
            {parseInlineMarkdown(quoteLines.join('\n'))}
          </blockquote>
        )
        continue
      }

      // Horizontal rule
      if (line.match(/^[-*_]{3,}$/)) {
        blocks.push(<hr key={blocks.length} className="markdown-hr" />)
        i++
        continue
      }

      // Unordered lists
      const ulMatch = line.match(/^[\s]*[-*+]\s+(.+)$/)
      if (ulMatch) {
        const items = []
        while (i < lines.length) {
          const itemMatch = lines[i].match(/^[\s]*[-*+]\s+(.+)$/)
          if (!itemMatch) break
          items.push(<li key={items.length}>{parseInlineMarkdown(itemMatch[1])}</li>)
          i++
        }
        blocks.push(<ul key={blocks.length} className="markdown-list">{items}</ul>)
        continue
      }

      // Ordered lists
      const olMatch = line.match(/^[\s]*\d+\.\s+(.+)$/)
      if (olMatch) {
        const items = []
        while (i < lines.length) {
          const itemMatch = lines[i].match(/^[\s]*\d+\.\s+(.+)$/)
          if (!itemMatch) break
          items.push(<li key={items.length}>{parseInlineMarkdown(itemMatch[1])}</li>)
          i++
        }
        blocks.push(<ol key={blocks.length} className="markdown-list markdown-list-ordered">{items}</ol>)
        continue
      }

      // Paragraphs (group consecutive non-empty lines)
      if (line.trim() !== '') {
        const paraLines = []
        while (i < lines.length && lines[i].trim() !== '' &&
               !lines[i].startsWith('```') &&
               !lines[i].match(/^#{1,6}\s+/) &&
               !lines[i].startsWith('>') &&
               !lines[i].match(/^[-*_]{3,}$/) &&
               !lines[i].match(/^[\s]*[-*+]\s+/) &&
               !lines[i].match(/^[\s]*\d+\.\s+/)) {
          paraLines.push(lines[i])
          i++
        }
        blocks.push(<p key={blocks.length} className="markdown-paragraph">{parseInlineMarkdown(paraLines.join(' '))}</p>)
        continue
      }

      // Empty line - skip
      i++
    }

    return <div className="markdown-rendered">{blocks}</div>
  }

  // Markdown renderer for AI drawer (bottom panel)
  const MarkdownRenderer = ({ text }) => {
    if (!text) return <span />
    return renderMarkdown(text)
  }

  // Render explanation markdown from structured data
  const renderExplanationMarkdown = (explanation) => {
    if (!explanation) return ''
    let md = ''
    md += `## Purpose\n${explanation.purpose || 'N/A'}\n\n`
    if (explanation.keyComponents?.length) {
      md += `## Key Components\n`
      explanation.keyComponents.forEach(c => { md += `- ${c}\n` })
      md += '\n'
    }
    if (explanation.complexity) {
      md += `## Complexity\n**Level:** ${explanation.complexity.level || 'N/A'} (${explanation.complexity.score || 'N/A'}/10)\n`
      if (explanation.complexity.factors?.length) {
        md += `**Factors:** ${explanation.complexity.factors.join(', ')}\n`
      }
      md += '\n'
    }
    if (explanation.dependencies?.length) {
      md += `## Dependencies\n`
      explanation.dependencies.forEach(d => { md += `- ${d}\n` })
      md += '\n'
    }
    if (explanation.potentialIssues?.length) {
      md += `## Potential Issues\n`
      explanation.potentialIssues.forEach(issue => {
        md += `### [${issue.severity?.toUpperCase() || 'UNKNOWN'}] ${issue.description || 'N/A'}\n`
        if (issue.location) md += `**Location:** ${issue.location}\n`
        if (issue.suggestion) md += `**Suggestion:** ${issue.suggestion}\n`
        md += '\n'
      })
    }
    if (explanation.refactoringSuggestions?.length) {
      md += `## Refactoring Suggestions\n`
      explanation.refactoringSuggestions.forEach(sug => {
        md += `### ${sug.title || 'Suggestion'}\n`
        md += `${sug.description || 'N/A'}\n`
        md += `**Impact:** ${sug.impact || 'N/A'} | **Effort:** ${sug.effort || 'N/A'}\n\n`
      })
    }
    if (explanation.summary) {
      md += `## Summary\n${explanation.summary}\n`
    }
    return md
  }

  // Render fix markdown
  const renderFixMarkdown = (fixedCode, explanation) => {
    let md = `## Fixed Code\n\`\`\`\n${fixedCode || 'No fixed code available.'}\n\`\`\`\n\n`
    if (explanation) {
      md += `## Explanation\n${explanation.summary || 'Fixed code generated.'}\n\n`
      if (explanation.potentialIssues?.length) {
        md += `## Issues Addressed\n`
        explanation.potentialIssues.forEach(issue => {
          md += `- [${issue.severity?.toUpperCase() || 'UNKNOWN'}] ${issue.description || 'N/A'}\n`
          if (issue.location) md += `  **Location:** ${issue.location}\n`
          if (issue.suggestion) md += `  **Fix:** ${issue.suggestion}\n`
        })
      }
    }
    return md
  }

  if (loading) {
    return (
      <div className="workspace-loading">
        <Loader2 size={32} className="spinner" />
        <p>Loading workspace...</p>
      </div>
    )
  }

  if (!repo) {
    return (
      <div className="workspace-error">
        <AlertCircle size={48} />
        <h2>Repository not found</h2>
        <button className="btn btn-primary" onClick={() => navigate('/dashboard')}>
          <ArrowLeft size={18} />
          <span>Back to Dashboard</span>
        </button>
      </div>
    )
  }

  const statusConfig = {
    completed: { label: 'Completed', icon: CheckCircle, color: 'success' },
    indexing: { label: 'Indexing', icon: Loader2, color: 'warning', animate: true },
    pending: { label: 'Pending', icon: Clock, color: 'muted' },
    failed: { label: 'Failed', icon: AlertCircle, color: 'danger' },
  }

  const status = statusConfig[repo.indexingStatus] || statusConfig.pending
  const StatusIcon = status.icon

  const tabs = [
    { id: 'chat', label: 'Ask Codebase', icon: MessageCircle, badge: messages.length },
    { id: 'prs', label: 'PR Reviewer', icon: GitPullRequest, badge: prs.length },
    { id: 'audit', label: 'Architecture & Audit', icon: Shield, badge: audit ? 1 : 0 },
    { id: 'explorer', label: 'Code Explorer', icon: Layout },
    { id: 'settings', label: 'Settings', icon: Settings },
  ]

  return (
    <div className="workspace">
      <header className="workspace-header">
        <button className="btn btn-ghost" onClick={() => navigate('/dashboard')}>
          <ArrowLeft size={18} />
          <span>Dashboard</span>
        </button>

        <div className="workspace-title">
          <div className="repo-icon">
            <FileCode size={24} />
          </div>
          <div className="workspace-title-text">
            <h1 title={repo.fullName}>
              <RepoName fullName={repo.fullName} />
            </h1>
            <div className="workspace-meta">
              <span className="language-badge">{repo.language || 'Unknown'}</span>
              <span className={`status-badge ${status.color}`}>
                <StatusIcon size={12} className={status.animate ? 'spin' : ''} />
                {status.label}
              </span>
            </div>
          </div>
        </div>

        <div className="workspace-stats">
          <div className="stat">
            <span className="stat-value">{repo.totalFilesIndexed || 0}</span>
            <span className="stat-label">Files</span>
          </div>
          <div className="stat">
            <span className="stat-value">{repo.totalChunksIndexed || 0}</span>
            <span className="stat-label">Chunks</span>
          </div>
          <div className="stat">
            <span className="stat-value">{repo.lastIndexedAt ? new Date(repo.lastIndexedAt).toLocaleDateString() : 'Never'}</span>
            <span className="stat-label">Last Indexed</span>
          </div>
        </div>

        <div className="workspace-header-actions">
          <a href={repo.htmlUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm" aria-label="View on GitHub">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z"/>
            </svg>
            <span>View on GitHub</span>
          </a>
        </div>
      </header>

      {error && (
        <div className="toast toast-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button onClick={() => setError('')} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="workspace-tabs" role="tablist">
        {tabs.map(tab => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            aria-controls={`${tab.id}-panel`}
            id={`${tab.id}-tab`}
            className={`tab-button ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => {
              updateTab(tab.id)
              if (tab.id === 'explorer' && fileTree.length === 0) loadFileTree()
            }}
          >
            <tab.icon size={18} />
            <span>{tab.label}</span>
            {tab.badge > 0 && <span className="tab-badge">{tab.badge}</span>}
          </button>
        ))}
      </div>

      <main className="workspace-main">
        {/* Chat Tab */}
        {activeTab === 'chat' && (
          <div className="chat-tab" id="chat-panel" role="tabpanel" aria-labelledby="chat-tab">
            <div className="chat-header">
              <div>
                <h2>
                  <MessageCircle size={20} />
                  Ask Codebase
                </h2>
                <p className="chat-subtitle">Ask anything about this codebase. I'll search the indexed code and give you specific answers with file references.</p>
              </div>
              {messages.length > 0 && (
                <button className="btn btn-ghost btn-sm" onClick={clearChatHistory} title="Clear chat history">
                  <Trash2 size={16} />
                  <span>Clear Chat</span>
                </button>
              )}
            </div>

            <div className="chat-messages" id="chat-messages" role="log" aria-live="polite">
              {messages.length === 0 ? (
                <div className="chat-empty">
                  <MessageCircle size={48} />
                  <h3>Start a conversation</h3>
                  <p>Ask me anything about this codebase</p>
                  <div className="suggested-prompts">
                    {suggestedPrompts.map((prompt, i) => (
                      <button
                        key={i}
                        className="suggested-prompt"
                        onClick={() => handleSuggestedPrompt(prompt)}
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, i) => {
                  return (
                    <div key={msg.id} className={`message ${msg.role}`}>
                      <div className="message-avatar">
                        {msg.role === 'user' ? (
                          <MessageSquare size={18} />
                        ) : (
                          <Brain size={18} />
                        )}
                      </div>
                      <div className="message-content">
                        <div className="message-header">
                          <span className="message-role">{msg.role === 'user' ? 'You' : 'RepoMind AI'}</span>
                          <span className="message-time">
                            {new Date(msg.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <div className={`message-text ${msg.isError ? 'error' : ''}`}>
                          {renderMarkdown(msg.content)}
                        </div>
                        {msg.sources && msg.sources.length > 0 && (
                          <div className="message-sources">
                            <strong>Sources:</strong>
                            {msg.sources.map((src, j) => (
                              <span key={j} className="source-tag" title={src.file}>
                                {src.file} <span className="relevance">({src.relevance}%)</span>
                              </span>
                            ))}
                          </div>
                        )}
                        {msg.confidence !== undefined && (
                          <div className="message-confidence">
                            Confidence: {Math.round(msg.confidence * 100)}%
                          </div>
                        )}
                        {msg.role === 'assistant' && !msg.isError && (
                          <button
                            className="copy-button"
                            onClick={() => copyToClipboard(msg.content)}
                            title="Copy to clipboard"
                          >
                            <Copy size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {chatLoading && (
                <div className="message assistant loading">
                  <div className="message-avatar">
                    <Brain size={18} />
                  </div>
                  <div className="message-content">
                    <div className="typing-indicator">
                      <span></span><span></span><span></span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="chat-input-area">
              <form onSubmit={(e) => { e.preventDefault(); sendMessage(); }}>
                <div className="input-wrapper">
                  <textarea
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask a question about the codebase..."
                    rows={1}
                    disabled={chatLoading}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        sendMessage()
                      }
                    }}
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-primary send-button"
                  onClick={sendMessage}
                  disabled={!chatInput.trim() || chatLoading}
                >
                  {chatLoading ? (
                    <Loader2 size={18} className="spin" />
                  ) : (
                    <Send size={18} />
                  )}
                </button>
              </form>
              <div className="chat-hint">
                Press <kbd>Enter</kbd> to send, <kbd>Shift+Enter</kbd> for new line
              </div>
            </div>
          </div>
        )}

        {/* PR Reviewer Tab */}
        {activeTab === 'prs' && (
          <div className="prs-tab" id="prs-panel" role="tabpanel" aria-labelledby="prs-tab">
            <div className="prs-header">
              <div>
                <h2>
                  <GitPullRequest size={20} />
                  Pull Request AI Reviewer
                </h2>
                <p className="prs-subtitle">Run AI code reviews on pull requests. Reviews include bugs, security issues, and improvement suggestions.</p>
              </div>
              <div className="prs-actions">
                <button className="btn btn-secondary" onClick={fetchPRs} disabled={prsLoading}>
                  <RefreshCw size={18} />
                  <span>Refresh</span>
                </button>
                <div className="manual-pr-input">
                  <input
                    type="number"
                    placeholder="PR Number"
                    value={manualPRNumber}
                    onChange={(e) => setManualPRNumber(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleManualPRReview()}
                  />
                  <button
                    className="btn btn-primary"
                    onClick={handleManualPRReview}
                    disabled={!manualPRNumber.trim() || prReviewLoading}
                  >
                    <Brain size={16} />
                    <span>Run AI Review</span>
                  </button>
                </div>
              </div>
            </div>

            {prsLoading ? (
              <div className="prs-loading">
                <Loader2 size={32} className="spinner" />
                <p>Loading pull requests...</p>
              </div>
            ) : prs.length === 0 ? (
              <div className="empty-state">
                <GitPullRequest size={48} />
                <h3>No pull requests found</h3>
                <p>Open a PR on GitHub or enter a PR number manually to run an AI review</p>
              </div>
            ) : (
              <div className="prs-list" role="list">
                {prs.map(pr => {
                  const reviewStatus = pr.aiReviewStatus || 'pending'
                  const statusConfig = {
                    completed: { label: 'Reviewed', color: 'success', icon: CheckCircle },
                    analyzing: { label: 'Analyzing', color: 'warning', icon: Loader2, animate: true },
                    pending: { label: 'Not Reviewed', color: 'muted', icon: Clock },
                    failed: { label: 'Failed', color: 'danger', icon: AlertCircle },
                  }
                  const s = statusConfig[reviewStatus] || statusConfig.pending
                  const StatusIcon = s.icon

                  return (
                    <div key={pr.number} className="pr-item" role="listitem">
                      <div className="pr-item-header">
                        <div className="pr-item-info">
                          <span className="pr-number">#{pr.number}</span>
                          <h3 className="pr-title" title={pr.title}>{pr.title}</h3>
                          <div className="pr-meta">
                            <span className="pr-branch" title={`${pr.headBranch} → ${pr.baseBranch}`}>
                              <GitBranch size={12} />
                              {pr.headBranch} → {pr.baseBranch}
                            </span>
                            <span className="pr-author">@{pr.author?.login}</span>
                            <span className="pr-date">
                              {new Date(pr.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                        <div className="pr-item-status">
                          <span className={`review-status-badge ${s.color} ${s.animate ? 'spin' : ''}`}>
                            <StatusIcon size={12} />
                            {s.label}
                          </span>
                        </div>
                      </div>
                      <div className="pr-item-actions">
                        <a href={pr.htmlUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                          <ExternalLink size={14} />
                          <span>View on GitHub</span>
                        </a>
                        {reviewStatus === 'completed' && prReview?.number === pr.number ? (
                          <button className="btn btn-secondary btn-sm" onClick={() => { setPrReview(pr); setShowPRReviewModal(true); }}>
                            <MessageSquare size={14} />
                            <span>View Review</span>
                          </button>
                        ) : reviewStatus === 'analyzing' ? (
                          <button className="btn btn-secondary btn-sm" disabled>
                            <Loader2 size={14} className="spin" />
                            <span>Analyzing...</span>
                          </button>
                        ) : reviewStatus === 'completed' ? (
                          <button className="btn btn-primary btn-sm" onClick={() => { setPrReview(pr); setShowPRReviewModal(true); }}>
                            <MessageSquare size={14} />
                            <span>View Review</span>
                          </button>
                        ) : (
                          <button
                            className="btn btn-primary btn-sm"
                            onClick={() => triggerPRReview(pr.number)}
                            disabled={reviewingPR === pr.number}
                          >
                            {reviewingPR === pr.number ? (
                              <>
                                <Loader2 size={14} className="spin" />
                                <span>Starting...</span>
                              </>
                            ) : (
                              <>
                                <Brain size={14} />
                                <span>Run AI Review</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* Architecture & Audit Tab */}
        {activeTab === 'audit' && (
          <div className="audit-tab" id="audit-panel" role="tabpanel" aria-labelledby="audit-tab">
            <div className="audit-header">
              <div>
                <h2>
                  <Shield size={20} />
                  Architecture & Security Audit
                </h2>
                <p className="audit-subtitle">Run a comprehensive AI-powered architecture audit of your codebase. Analyzes tech stack, security, code quality, and provides actionable improvements.</p>
              </div>
              <button
                className="btn btn-primary"
                onClick={runAudit}
                disabled={auditLoading}
              >
                {auditLoading ? (
                  <>
                    <Loader2 size={18} className="spin" />
                    <span>Running Audit...</span>
                  </>
                ) : audit ? (
                  <>
                    <RefreshCw size={18} />
                    <span>Re-run Audit</span>
                  </>
                ) : (
                  <>
                    <Shield size={18} />
                    <span>Run AI Codebase Audit</span>
                  </>
                )}
              </button>
            </div>

            {/* Audit Error State */}
            {auditError && (
              <div className={`audit-error ${auditRetryable ? 'audit-error--retryable' : ''}`} role="alert">
                <div className="audit-error-content">
                  <AlertTriangle size={24} className="audit-error-icon" />
                  <div className="audit-error-text">
                    <h3>Unable to Generate Audit</h3>
                    <p>{auditError}</p>
                  </div>
                </div>
                {auditRetryable && (
                  <div className="audit-error-actions">
                    <button
                      className="btn btn-primary"
                      onClick={runAudit}
                      disabled={auditLoading}
                    >
                      <RotateCw size={16} />
                      <span>Try Again</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {audit && (
              <div className="audit-content">
                <div className="audit-summary-card">
                  <div className="audit-score">
                    <span className="score-value">{audit.codeQualityScore}</span>
                    <span className="score-label">Code Quality Score</span>
                    <div className="score-bar">
                      <div className="score-fill" style={{ width: `${audit.codeQualityScore}%` }} />
                    </div>
                  </div>
                  <div className="audit-meta">
                    <div className="meta-item">
                      <span className="meta-label">Tech Stack</span>
                      <span className="meta-value">{audit.techStack?.length || 0} technologies</span>
                    </div>
                    <div className="meta-item">
                      <span className="meta-label">Security Findings</span>
                      <span className="meta-value">{audit.securityFindings?.length || 0} issues</span>
                    </div>
                    <div className="meta-item">
                      <span className="meta-label">Recommendations</span>
                      <span className="meta-value">{audit.recommendedImprovements?.length || 0} items</span>
                    </div>
                    <div className="meta-item">
                      <span className="meta-label">Generated</span>
                      <span className="meta-value">{audit.generatedAt ? new Date(audit.generatedAt).toLocaleString() : 'N/A'}</span>
                    </div>
                  </div>
                </div>

                <div className="audit-sections">
                  <div className="audit-section">
                    <h3>
                      <Zap size={18} />
                      Architecture Summary
                    </h3>
                    <p>{audit.architectureSummary || 'No summary available'}</p>
                  </div>

                  <div className="audit-section">
                    <h3>
                      <Code size={18} />
                      Tech Stack
                    </h3>
                    <div className="tech-stack-tags">
                      {audit.techStack?.map((tech, i) => (
                        <span key={i} className="tech-tag">{tech}</span>
                      ))}
                    </div>
                  </div>

                  <div className="audit-section">
                    <h3>
                      <Shield size={18} />
                      Security Findings
                    </h3>
                    {audit.securityFindings && audit.securityFindings.length > 0 ? (
                      <div className="findings-list">
                        {audit.securityFindings.map((finding, i) => (
                          <div key={i} className={`finding-item ${finding.severity}`}>
                            <div className="finding-header">
                              <span className={`severity-badge ${finding.severity}`}>{finding.severity.toUpperCase()}</span>
                              <span className="finding-category">{finding.category}</span>
                              <h4>{finding.title}</h4>
                            </div>
                            <p>{finding.description}</p>
                            <div className="finding-recommendation">
                              <Lightbulb size={14} />
                              <span>{finding.recommendation}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="no-findings">
                        <CheckCircle size={24} />
                        <p>No security issues detected</p>
                      </div>
                    )}
                  </div>

                  <div className="audit-section">
                    <h3>
                      <Lightbulb size={18} />
                      Recommended Improvements
                    </h3>
                    {audit.recommendedImprovements && audit.recommendedImprovements.length > 0 ? (
                      <div className="improvements-list">
                        {audit.recommendedImprovements.map((imp, i) => (
                          <div key={i} className={`improvement-item ${imp.priority}`}>
                            <div className="improvement-header">
                              <span className={`priority-badge ${imp.priority}`}>{imp.priority.toUpperCase()}</span>
                              <span className="improvement-category">{imp.category}</span>
                              <h4>{imp.title}</h4>
                            </div>
                            <p>{imp.description}</p>
                            <div className="improvement-meta">
                              <span className="effort-badge">{imp.effort} effort</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>No specific recommendations at this time.</p>
                    )}
                  </div>

                  <div className="audit-section">
                    <h3>
                      <BarChart size={18} />
                      Code Quality Breakdown
                    </h3>
                    <div className="quality-breakdown">
                      {audit.codeQualityBreakdown && Object.entries(audit.codeQualityBreakdown).map(([key, value]) => (
                        <div key={key} className="quality-metric">
                          <span className="metric-label">{key.charAt(0).toUpperCase() + key.slice(1)}</span>
                          <div className="metric-bar">
                            <div className="metric-fill" style={{ width: `${value}%` }} />
                          </div>
                          <span className="metric-value">{value}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Code Explorer Tab */}
        {activeTab === 'explorer' && (
          <div className="explorer-tab" id="explorer-panel" role="tabpanel" aria-labelledby="explorer-tab">
            {/* VS Code-style horizontal split with resize handle */}
            <div className="ide-workbench" ref={workbenchRef}>
              {/* Left Pane: File Tree */}
              <div className="ide-tree-pane" style={{ '--sidebar-w': `${sidebarWidth}px` }}>
                <div className="ide-tree-header">
                  <span className="ide-tree-title">
                    <FolderOpen size={14} />
                    Files
                  </span>
                  <span className="ide-file-count">{fileTree.length} items</span>
                </div>
                <div className="ide-tree-toolbar">
                  <input
                    type="text"
                    placeholder="Search files..."
                    value={treeSearch}
                    onChange={handleTreeSearch}
                    className="ide-tree-search"
                  />
                  {treeSearch && (
                    <button className="ide-btn-clear" onClick={clearSearch} title="Clear search">
                      <X size={14} />
                    </button>
                  )}
                  <button
                    className="ide-btn-refresh"
                    onClick={loadFileTree}
                    disabled={fileTreeLoading}
                    title="Refresh"
                  >
                    {fileTreeLoading ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <RefreshCw size={14} />
                    )}
                  </button>
                </div>
                <div className="ide-tree-container">
                  {treeError ? (
                    <div className="ide-tree-error">
                      <AlertCircle size={32} />
                      <p>{treeError}</p>
                      <button
                        className="btn btn-primary"
                        onClick={() => { setTreeError(null); loadFileTree() }}
                      >
                        <RefreshCw size={16} />
                        <span>Retry</span>
                      </button>
                    </div>
                  ) : fileTreeLoading ? (
                    <div className="ide-tree-loading">
                      <Loader2 size={24} className="spinner" />
                      <p>Loading file tree...</p>
                    </div>
                  ) : nestedTree.length === 0 && !treeSearch ? (
                    <div className="ide-tree-empty">
                      <FolderOpen size={32} />
                      <p>Click refresh to load file tree</p>
                    </div>
                  ) : treeSearch && searchResults.length === 0 ? (
                    <div className="ide-tree-empty">
                      <Search size={32} />
                      <p>No files match &quot;{treeSearch}&quot;</p>
                    </div>
                  ) : treeSearch && searchResults.length > 0 ? (
                    <ul className="ide-tree-list search-mode">
                      {renderSearchResults({
                        results: searchResults,
                        onSelect: loadFileContent,
                        selectedPath: selectedFile?.path || '',
                      })}
                    </ul>
                  ) : (
                    <ul className="ide-tree-list">
                      {nestedTree.map(node =>
                        renderTreeNode({
                          node,
                          depth: 0,
                          isSearchMode: false,
                          expandedFolders,
                          onToggle: toggleFolder,
                          onSelect: loadFileContent,
                          selectedPath: selectedFile?.path || '',
                        })
                      )}
                    </ul>
                  )}
                </div>
              </div>

              {/* Vertical resize handle between sidebar and editor */}
              <div
                className={`ide-resize-handle-vertical ${isResizingSidebar ? 'resizing' : ''}`}
                onPointerDown={startSidebarResize}
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize file tree sidebar"
              >
                <GripVertical size={14} />
              </div>

              {/* Right Pane: Editor (1fr) */}
              <div className="ide-editor-pane" ref={editorPaneRef}>
                {selectedFile ? (
                  <div className="ide-file-viewer">
                    {/* Editor Toolbar */}
                    <div className="ide-editor-header">
                      <div className="ide-breadcrumbs">
                        {getBreadcrumbs(selectedFile.path).map((crumb, i, arr) => {
                          const isLast = i === arr.length - 1
                          return (
                            <span key={crumb.path} className={`ide-breadcrumb ${isLast ? 'active' : ''}`} title={crumb.path}>
                              <span className="ide-breadcrumb-name">{crumb.name}</span>
                              {!isLast && <span className="ide-breadcrumb-separator">/</span>}
                            </span>
                          )
                        })}
                      </div>
                      <div className="ide-editor-meta">
                        <span className="ide-language-badge">{getLanguageLabel(selectedFile.path)}</span>
                        <span className="ide-line-count">{fileContent.split('\n').length} lines</span>
                      </div>
                      <div className="ide-editor-actions">
                        {copyFeedback && <span className="ide-copy-feedback">{copyFeedback}</span>}
                        <button className="ide-btn-copy" onClick={copyCode} title="Copy file" disabled={fileContentLoading || !fileContent}>
                          <Copy size={16} />
                        </button>
                        <button className="ide-btn-explain" onClick={explainFile} title="Explain file" disabled={!fileContent || aiDrawerLoading}>
                          <Brain size={16} />
                        </button>
                        <button className="ide-btn-fix" onClick={generateFix} title="Generate fix" disabled={!fileContent || aiDrawerLoading}>
                          <Zap size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Editor Content */}
                    <div
                      ref={codeViewerRef}
                      className="ide-code-viewer"
                    >
                      {fileContentLoading ? (
                        <div className="ide-loading-overlay">
                          <Loader2 size={24} className="spinner" />
                          <p>Loading file...</p>
                        </div>
                      ) : (
                        <div className="ide-code-inner">
                          <div className="ide-line-numbers">
                            {fileContent.split('\n').map((_, i) => (
                              <div key={i} className="line-number">{i + 1}</div>
                            ))}
                          </div>
                          <pre className="ide-code-content">
                            <code className={`language-${getLanguageForFile(selectedFile.path)}`}>
                              {fileContent}
                            </code>
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="ide-welcome">
                    <div className="welcome-content">
                      <Layout size={64} />
                      <h2>No file selected</h2>
                      <p>Select a file from the explorer to view its contents</p>
                      <div className="welcome-shortcuts">
                        <kbd>Cmd</kbd>+<kbd>P</kbd> Quick open
                        <kbd>Cmd</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> Search files
                      </div>
                    </div>
                  </div>
                )}

                {/* Bottom Panel: AI Explanation / Fix */}
                {bottomPanelOpen && (
                  <>
                    <div
                      className={`ide-resize-handle-horizontal ${isResizingBottomPanel ? 'resizing' : ''}`}
                      onPointerDown={startBottomPanelResize}
                      role="separator"
                      aria-orientation="horizontal"
                      aria-label="Resize bottom panel"
                    >
                      <GripHorizontal size={14} />
                    </div>
                    <div className="ide-bottom-panel" style={{ height: bottomPanelHeight }}>
                      <div className="ide-bottom-panel-header">
                        <div className="ide-bottom-panel-tabs">
                          <button
                            className={`ide-bottom-tab ${bottomPanelTab === 'explanation' ? 'active' : ''}`}
                            onClick={() => setBottomPanelTab('explanation')}
                            disabled={aiDrawerLoading}
                          >
                            <MessageSquare size={16} />
                            Explain
                          </button>
                          <button
                            className={`ide-bottom-tab ${bottomPanelTab === 'fix' ? 'active' : ''}`}
                            onClick={() => setBottomPanelTab('fix')}
                            disabled={aiDrawerLoading}
                          >
                            <Zap size={16} />
                            Fix
                          </button>
                        </div>
                        <button className="ide-bottom-panel-close" onClick={() => setBottomPanelOpen(false)} aria-label="Close panel">
                          <X size={16} />
                        </button>
                      </div>
                      <div className="ide-bottom-panel-content">
                        {bottomPanelTab === 'explanation' && (
                          <div className="explanation-panel">
                            {aiDrawerLoading ? (
                              <div className="ai-loading">
                                <Loader2 size={24} className="spinner" />
                                <p>Analyzing file...</p>
                              </div>
                            ) : fileExplanation ? (
                              <MarkdownRenderer text={renderExplanationMarkdown(fileExplanation)} />
                            ) : (
                              <div className="ai-empty">
                                <Brain size={32} />
                                <p>Click "Explain file" to get an AI-powered explanation</p>
                              </div>
                            )}
                          </div>
                        )}
                        {bottomPanelTab === 'fix' && (
                          <div className="fix-panel">
                            {aiDrawerLoading ? (
                              <div className="ai-loading">
                                <Loader2 size={24} className="spinner" />
                                <p>Generating fix...</p>
                              </div>
                            ) : fileFix ? (
                              <MarkdownRenderer text={renderFixMarkdown(fileFix, fileExplanation)} />
                            ) : (
                              <div className="ai-empty">
                                <Zap size={32} />
                                <p>Click "Generate fix" to get AI-suggested improvements</p>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Settings Tab */}
        {activeTab === 'settings' && (
          <div className="settings-tab" id="settings-panel" role="tabpanel" aria-labelledby="settings-tab">
            <div className="settings-header">
              <h2>
                <Settings size={24} />
                Repository Settings
              </h2>
              <p className="settings-subtitle">Configure repository behavior, indexing options, and integrations.</p>
            </div>

            <div className="settings-grid">
              <div className="settings-section">
                <h3>General</h3>
                <div className="setting-item">
                  <label>Repository</label>
                  <span className="setting-value" title={repo.fullName}>{repo.fullName}</span>
                </div>
                <div className="setting-item">
                  <label>Visibility</label>
                  <span className="setting-value">{repo.isPrivate ? 'Private' : 'Public'}</span>
                </div>
                <div className="setting-item">
                  <label>Default Branch</label>
                  <span className="setting-value">{repo.defaultBranch || 'main'}</span>
                </div>
                <div className="setting-item">
                  <label>Language</label>
                  <span className="setting-value">{repo.language || 'Unknown'}</span>
                </div>
              </div>

              <div className="settings-section">
                <h3>Indexing Status</h3>
                <div className="setting-item">
                  <label>Status</label>
                  <span className="setting-value">
                    <span className={`badge ${status.color}`}>
                      <StatusIcon size={12} className={status.animate ? 'spin' : ''} />
                      {status.label}
                    </span>
                  </span>
                </div>
                <div className="setting-item">
                  <label>Files Indexed</label>
                  <span className="setting-value">{repo.totalFilesIndexed || 0}</span>
                </div>
                <div className="setting-item">
                  <label>Chunks Indexed</label>
                  <span className="setting-value">{repo.totalChunksIndexed || 0}</span>
                </div>
                <div className="setting-item">
                  <label>Last Indexed</label>
                  <span className="setting-value">{repo.lastIndexedAt ? new Date(repo.lastIndexedAt).toLocaleString() : 'Never'}</span>
                </div>
              </div>

              <div className="settings-section">
                <h3>Actions</h3>
                <div className="settings-actions">
                  <button className="btn btn-secondary" onClick={loadFileTree} disabled={fileTreeLoading}>
                    <RefreshCw size={16} />
                    <span>Refresh File Tree</span>
                  </button>
                  {repo.indexingStatus !== 'indexing' && (
                    <button className="btn btn-primary" onClick={() => handleReindex(repo)}>
                      <Zap size={16} />
                      <span>Re-index Repository</span>
                    </button>
                  )}
                  {repo.indexingStatus === 'indexing' && (
                    <button className="btn btn-secondary" disabled>
                      <Loader2 size={16} className="spin" />
                      <span>Indexing in progress...</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="settings-section danger-zone">
                <h3>
                  <AlertTriangle size={16} />
                  Danger Zone
                </h3>
                <p>Irreversible actions. Please proceed with caution.</p>
                <button
                  className="btn btn-danger"
                  onClick={() => handleDisconnectRepo(repo.id)}
                >
                  <Trash2 size={16} />
                  <span>Disconnect Repository</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PR Review Modal */}
        {showPRReviewModal && prReview && (
          <div className="modal-overlay" onClick={() => setShowPRReviewModal(false)} role="dialog" aria-modal="true" aria-labelledby="pr-review-title">
            <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <h2 id="pr-review-title">
                  <MessageSquare size={20} />
                  AI Code Review - PR #{prReview.number}
                </h2>
                <button className="modal-close" onClick={() => setShowPRReviewModal(false)} aria-label="Close">
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">
                <div className="pr-review-header">
                  <h3>{prReview.title}</h3>
                  <div className="pr-review-meta">
                    <span className="pr-branch" title={`${prReview.headBranch} → ${prReview.baseBranch}`}>
                      <GitBranch size={14} />
                      {prReview.headBranch} → {prReview.baseBranch}
                    </span>
                    <span className="pr-author">@{prReview.author?.login}</span>
                    <a href={prReview.htmlUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                      <ExternalLink size={14} />
                      View on GitHub
                    </a>
                  </div>
                </div>

                <div className="review-summary">
                  <h4>Summary</h4>
                  <p>{prReview.aiReviewSummary}</p>
                </div>

                {prReview.aiReviewDetails?.issues && prReview.aiReviewDetails.issues.length > 0 ? (
                  <div className="review-issues">
                    <h4>Issues Found ({prReview.aiReviewDetails.issues.length})</h4>
                    {prReview.aiReviewDetails.issues.map((issue, i) => (
                      <div key={i} className={`review-issue ${issue.severity}`}>
                        <div className="issue-header">
                          <span className={`severity-badge ${issue.severity}`}>{issue.severity.toUpperCase()}</span>
                          <span className="issue-category">{issue.category}</span>
                          <span className="issue-file">{issue.file}:{issue.line}</span>
                        </div>
                        <h5>{issue.title}</h5>
                        <p>{issue.description}</p>
                        {issue.suggestion && (
                          <div className="issue-suggestion">
                            <Lightbulb size={14} />
                            <div>
                              <strong>Suggestion:</strong> {issue.suggestion}
                            </div>
                          </div>
                        )}
                        {issue.codeSnippet && (
                          <pre className="code-snippet"><code>{issue.codeSnippet}</code></pre>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="no-issues">
                    <CheckCircle size={32} />
                    <h4>No issues found</h4>
                    <p>This PR looks good! No issues detected by the AI reviewer.</p>
                  </div>
                )}

                {prReview.aiReviewDetails?.positives && prReview.aiReviewDetails.positives.length > 0 && (
                  <div className="review-positives">
                    <h4>
                      <CheckCircle size={16} />
                      Positive Findings
                    </h4>
                    <ul>
                      {prReview.aiReviewDetails.positives.map((positive, i) => (
                        <li key={i}>{positive}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="modal-footer">
                  <button className="btn btn-primary" onClick={copyReviewToClipboard}>
                    <Copy size={16} />
                    Copy Review
                  </button>
                  <button className="btn btn-secondary" onClick={() => setShowPRReviewModal(false)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Audit Modal */}
        {showAuditModal && audit && (
          <div className="modal-overlay" onClick={() => setShowAuditModal(false)} role="dialog" aria-modal="true" aria-labelledby="audit-modal-title">
            <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <h2 id="audit-modal-title">
                  <Shield size={20} />
                  Architecture & Security Audit
                </h2>
                <button className="modal-close" onClick={() => setShowAuditModal(false)} aria-label="Close">
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body">
                {/* Audit content would go here - similar to audit tab */}
                <p>Audit details modal - view full results in the Architecture & Audit tab.</p>
                <div className="modal-footer">
                  <button className="btn btn-secondary" onClick={() => setShowAuditModal(false)}>
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {confirmState && (
          <ConfirmModal
            isOpen={true}
            onClose={() => setConfirmState(null)}
            onConfirm={confirmState.onConfirm}
            title={confirmState.title}
            message={confirmState.message}
            type={confirmState.type}
            variant={confirmState.variant}
            confirmText={confirmState.confirmText}
            cancelText={confirmState.cancelText}
            confirmLoading={confirmState.confirmLoading}
          />
        )}
      </main>
    </div>
  )
}

// Splits "owner/repo" so the meaningful repo name is the part that stays
// visible when space runs out — the owner prefix is the one that truncates.
function RepoName({ fullName }) {
  const slash = fullName.indexOf('/')
  if (slash === -1) return <>{fullName}</>
  return (
    <>
      <span className="repo-name-owner">{fullName.slice(0, slash + 1)}</span>
      <span className="repo-name-value">{fullName.slice(slash + 1)}</span>
    </>
  )
}

// Helper functions for Code Explorer rendering
function renderTreeNode({ node, depth, isSearchMode, expandedFolders, onToggle, onSelect, selectedPath }) {
  const isExpanded = expandedFolders.has(node.path)
  const isSelected = selectedPath === node.path
  const hasChildren = node.type === 'tree' && node.children && node.children.length > 0

  if (node.type === 'tree') {
    return (
      <li key={node.path} className="tree-folder">
        <div
          className={`folder-header ${isSelected ? 'selected' : ''}`}
          onClick={() => onToggle(node.path)}
          style={{ paddingLeft: `${12 + depth * 16}px` }}
        >
          <span className={`folder-toggle ${isExpanded ? 'open' : ''}`}>
            <ChevronRight size={12} />
          </span>
          <span className="folder-icon">
            <FolderOpen size={14} />
          </span>
          <span className="tree-item-name" title={node.name}>{node.name}</span>
        </div>
        {isExpanded && hasChildren && (
          <ul className="folder-children">
            {node.children.map(child =>
              renderTreeNode({
                node: child,
                depth: depth + 1,
                isSearchMode,
                expandedFolders,
                onToggle,
                onSelect,
                selectedPath,
              })
            )}
          </ul>
        )}
      </li>
    )
  } else {
    return (
      <li key={node.path} className="tree-file">
        <div
          className={`tree-file ${isSelected ? 'selected' : ''}`}
          onClick={() => onSelect(node)}
          style={{ paddingLeft: `${12 + depth * 16}px` }}
        >
          <span className="folder-toggle spacer" />
          <span className="file-icon">
            <File size={14} />
          </span>
          <span className="tree-item-name" title={node.name}>{node.name}</span>
        </div>
      </li>
    )
  }
}

function renderSearchResults({ results, onSelect, selectedPath }) {
  return results.map(file => (
    <li key={file.path} className={`search-result ${selectedPath === file.path ? 'selected' : ''}`} onClick={() => onSelect(file)} title={file.path}>
      <div className="search-result-info">
        <span className="search-result-name">
          <File size={14} className="file-icon" />
          <span className="search-result-name-text">{file.name}</span>
        </span>
        <span className="search-result-path">{file.path.replace('/' + file.name, '') || '/'}</span>
      </div>
    </li>
  ))
}

function getLanguageForFile(path) {
  const ext = path.split('.').pop()?.toLowerCase()
  const map = {
    ts: 'typescript', tsx: 'typescript',
    js: 'javascript', jsx: 'javascript',
    py: 'python',
    go: 'go',
    rs: 'rust',
    java: 'java',
    cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp',
    c: 'c', h: 'c',
    rb: 'ruby',
    php: 'php',
    swift: 'swift',
    kt: 'kotlin',
    cs: 'csharp',
    json: 'json',
    yaml: 'yaml', yml: 'yaml',
    md: 'markdown',
    sql: 'sql',
    sh: 'bash',
    dockerfile: 'dockerfile',
    tf: 'hcl',
  }
  return map[ext] || 'text'
}

function getLanguageLabel(path) {
  const ext = path.split('.').pop()?.toLowerCase()
  const labels = {
    ts: 'TypeScript', tsx: 'TSX',
    js: 'JavaScript', jsx: 'JSX',
    py: 'Python',
    go: 'Go',
    rs: 'Rust',
    java: 'Java',
    cpp: 'C++', cc: 'C++', cxx: 'C++', hpp: 'C++',
    c: 'C', h: 'C Header',
    rb: 'Ruby',
    php: 'PHP',
    swift: 'Swift',
    kt: 'Kotlin',
    cs: 'C#',
    json: 'JSON',
    yaml: 'YAML', yml: 'YAML',
    md: 'Markdown',
    sql: 'SQL',
    sh: 'Shell',
    dockerfile: 'Dockerfile',
    tf: 'Terraform',
  }
  return labels[ext] || 'Text'
}