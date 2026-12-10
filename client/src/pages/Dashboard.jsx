import { useState, useEffect, useCallback } from 'react'
import { api } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import Navbar from '../components/Navbar'
import {
  FolderGit2, Search, Plus, GitPullRequest,
  CheckCircle, AlertCircle, Clock, X, Loader2,
  ExternalLink, RefreshCw,
  Trash2, Play, FileCode, Code, Filter, Columns
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import './Dashboard.css'

export default function Dashboard() {
  const navigate = useNavigate()
  const [repos, setRepos] = useState([])
  const [githubRepos, setGithubRepos] = useState([])
  const [loading, setLoading] = useState(true)
  const [reposLoading, setReposLoading] = useState(false)
  const [githubReposLoading, setGithubReposLoading] = useState(false)
  const [showConnectModal, setShowConnectModal] = useState(false)
  const [githubSearch, setGithubSearch] = useState('')
  const [connecting, setConnecting] = useState(null)
  const [error, setError] = useState('')
  const [reindexing, setReindexing] = useState(null)
  const [confirmState, setConfirmState] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterLanguage, setFilterLanguage] = useState('all')
  const [filterStatus, setFilterStatus] = useState('all')
  const [viewMode, setViewMode] = useState('grid')

  const fetchConnectedRepos = useCallback(async () => {
    try {
      setReposLoading(true)
      const response = await api.get('/repos')
      setRepos(response.data.repositories || [])
    } catch (err) {
      console.error('Failed to fetch repos:', err)
    } finally {
      setReposLoading(false)
    }
  }, [])

  const fetchGitHubRepos = useCallback(async () => {
    try {
      setGithubReposLoading(true)
      const response = await api.get('/repos/github')
      setGithubRepos(response.data.repositories || [])
    } catch (err) {
      console.error('Failed to fetch GitHub repos:', err)
      setError('Failed to load GitHub repositories. Make sure your GitHub account is connected.')
    } finally {
      setGithubReposLoading(false)
    }
  }, [])

  const fetchAll = useCallback(async () => {
    setLoading(true)
    await fetchConnectedRepos()
    setLoading(false)
  }, [fetchConnectedRepos])

  useEffect(() => {
    fetchAll()
  }, [fetchAll])

  const handleConnectRepo = async (repo) => {
    setConnecting(repo.githubRepoId)
    setError('')
    try {
      await api.post('/repos/connect', { githubRepoId: repo.githubRepoId })
      setShowConnectModal(false)
      await fetchConnectedRepos()
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to connect repository')
    } finally {
      setConnecting(null)
    }
  }

  const handleDisconnectRepo = (repoId) => {
    setConfirmState({
      type: 'danger',
      title: 'Disconnect Repository',
      message: 'Are you sure you want to disconnect this repository? This cannot be undone.',
      onConfirm: async () => {
        try {
          await api.delete(`/repos/${repoId}`)
          await fetchConnectedRepos()
        } catch (err) {
          setError('Failed to disconnect repository')
        }
      },
    })
  }

  const handleReindex = async (repo) => {
    setReindexing(repo.id)
    try {
      await api.post(`/repos/${repo.id}/reindex`)
      await fetchConnectedRepos()
    } catch (err) {
      setError('Failed to trigger re-index')
    } finally {
      setReindexing(null)
    }
  }

  const getStatusConfig = (status) => {
    const configs = {
      completed: { label: 'Completed', icon: CheckCircle, color: 'success' },
      indexing: { label: 'Indexing', icon: Loader2, color: 'warning', animate: true },
      pending: { label: 'Pending', icon: Clock, color: 'muted' },
      failed: { label: 'Failed', icon: AlertCircle, color: 'danger' },
    }
    return configs[status] || configs.pending
  }

  const getLanguageColor = (language) => {
    const colors = {
      TypeScript: '#3178c6',
      JavaScript: '#f1e05a',
      Python: '#3572A5',
      Go: '#00ADD8',
      Rust: '#dea584',
      Java: '#b07219',
      'C++': '#f34b7d',
      C: '#555555',
      Ruby: '#701516',
      PHP: '#4F5D95',
      Swift: '#ffac45',
      Kotlin: '#A97BFF',
    }
    return colors[language] || '#8b949e'
  }

  const filteredRepos = repos.filter(repo => {
    const matchesSearch = repo.fullName.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesLanguage = filterLanguage === 'all' || repo.language === filterLanguage
    const matchesStatus = filterStatus === 'all' || repo.indexingStatus === filterStatus
    return matchesSearch && matchesLanguage && matchesStatus
  })

  const languages = [...new Set(repos.map(r => r.language).filter(Boolean))]

  const filteredGithubRepos = githubRepos.filter(repo =>
    repo.fullName.toLowerCase().includes(githubSearch.toLowerCase())
  )

  const openConnectModal = () => {
    setGithubSearch('')
    setShowConnectModal(true)
    fetchGitHubRepos()
  }

  if (loading) {
    return (
      <div className="dashboard-loading">
        <Loader2 size={32} className="spinner" />
        <p>Loading dashboard...</p>
      </div>
    )
  }

  return (
    <>
      <div className="dashboard">
        <Navbar />

        {error && (
          <div className="toast toast-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
            <button onClick={() => setError('')} aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        )}

        <main className="dashboard-main">
          <section className="dashboard-section" aria-labelledby="repos-heading">
            <div className="section-header">
              <div className="section-title-group">
                <h2 id="repos-heading">
                  <FolderGit2 size={20} />
                  Connected Repositories
                </h2>
                {repos.length > 0 && (
                  <div className="repo-count">
                    {repos.length} {repos.length === 1 ? 'repository' : 'repositories'}
                  </div>
                )}
              </div>
              <div className="section-actions">
                <div className="search-filter-bar">
                  <div className="search-input-wrapper">
                    <Search size={16} />
                    <input
                      type="search"
                      placeholder="Search repositories..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="search-input"
                      aria-label="Search repositories"
                    />
                  </div>
                  <select
                    value={filterLanguage}
                    onChange={(e) => setFilterLanguage(e.target.value)}
                    className="filter-select"
                    aria-label="Filter by language"
                  >
                    <option value="all">All Languages</option>
                    {languages.map(lang => (
                      <option key={lang} value={lang}>{lang}</option>
                    ))}
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="filter-select"
                    aria-label="Filter by status"
                  >
                    <option value="all">All Status</option>
                    <option value="completed">Completed</option>
                    <option value="indexing">Indexing</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                  </select>
                  <div className="view-toggle" role="group" aria-label="View mode">
                    <button
                      className={`view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                      onClick={() => setViewMode('grid')}
                      aria-label="Grid view"
                      aria-pressed={viewMode === 'grid'}
                    >
                      <Columns size={16} />
                    </button>
                    <button
                      className={`view-btn ${viewMode === 'list' ? 'active' : ''}`}
                      onClick={() => setViewMode('list')}
                      aria-label="List view"
                      aria-pressed={viewMode === 'list'}
                    >
                      <Filter size={16} />
                    </button>
                  </div>
                </div>
                <button
                  className="btn btn-primary"
                  onClick={openConnectModal}
                >
                  <Plus size={18} />
                  <span>Connect Repository</span>
                </button>
              </div>
            </div>

            {reposLoading ? (
              <div className="repos-skeleton" role="status" aria-label="Loading repositories">
                {[1, 2, 3].map(i => <div key={i} className="skeleton repo-skeleton" />)}
              </div>
            ) : filteredRepos.length === 0 ? (
              <div className="empty-state">
                {repos.length === 0 ? (
                  <>
                    <FolderGit2 size={48} />
                    <h3>No repositories connected</h3>
                    <p>Connect a GitHub repository to start AI-powered code reviews</p>
                    <button className="btn btn-primary" onClick={openConnectModal}>
                      <Plus size={18} />
                      <span>Connect Your First Repository</span>
                    </button>
                  </>
                ) : (
                  <>
                    <Search size={48} />
                    <h3>No repositories match your filters</h3>
                    <p>Try adjusting your search or filter criteria</p>
                    <button className="btn btn-secondary" onClick={() => { setSearchQuery(''); setFilterLanguage('all'); setFilterStatus('all'); }}>
                      <X size={16} />
                      <span>Clear Filters</span>
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className={`repos-grid ${viewMode}`} role="list">
                {filteredRepos.map(repo => {
                  const status = getStatusConfig(repo.indexingStatus)
                  const StatusIcon = status.icon
                  const langColor = getLanguageColor(repo.language)

                  return (
                    <article key={repo.id} className="repo-card" role="listitem">
                      <div className="repo-header">
                        <div className="repo-info">
                          <div className="repo-icon" style={{ background: `${langColor}15`, borderColor: `${langColor}40` }}>
                            <FileCode size={20} style={{ color: langColor }} />
                          </div>
                          <div>
                            <h3 className="repo-name" title={repo.fullName}>
                              <RepoName fullName={repo.fullName} />
                            </h3>
                            <div className="repo-meta">
                              <span className="repo-language" style={{ color: langColor }}>
                                <span className="lang-dot" style={{ background: langColor }} />
                                {repo.language || 'Unknown'}
                              </span>
                              <span className="repo-visibility">
                                {repo.isPrivate ? (
                                  <>
                                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M8 1a7 7 0 0 1 7 7v4H1V8a7 7 0 0 1 7-7zm0 2a5 5 0 0 0-5 5v4h10V8a5 5 0 0 0-5-5zM4 8a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v1H4V8z"/></svg>
                                    Private
                                  </>
                                ) : (
                                  <>
                                    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor"><path d="M8 15A7 7 0 1 1 8 1a7 7 0 0 1 0 14zm0 1A8 8 0 1 0 8 0a8 8 0 0 0 0 16z"/><path d="M8 4a.5.5 0 0 1 .5.5v3a.5.5 0 0 1-1 0v-3A.5.5 0 0 1 8 4z"/></svg>
                                    Public
                                  </>
                                )}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="repo-status">
                          <StatusIcon size={16} className={`status-icon ${status.color} ${status.animate ? 'spin' : ''}`} />
                          <span className={`status-label ${status.color}`}>{status.label}</span>
                        </div>
                      </div>

                      <div className="repo-stats">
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

                      <div className="repo-actions">
                        <a href={repo.htmlUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm" aria-label="View on GitHub">
                          <ExternalLink size={14} />
                          <span>View on GitHub</span>
                        </a>
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => navigate(`/repos/${repo.id}`)}
                        >
                          <Code size={14} />
                          <span>Open Workspace</span>
                        </button>
                        {repo.indexingStatus === 'pending' || repo.indexingStatus === 'failed' ? (
                          <button className="btn btn-secondary btn-sm" onClick={() => handleReindex(repo)} disabled={reindexing === repo.id}>
                            {reindexing === repo.id ? (
                              <>
                                <Loader2 size={14} className="spin" />
                                <span>Triggering...</span>
                              </>
                            ) : (
                              <>
                                <Play size={14} />
                                <span>Re-index</span>
                              </>
                            )}
                          </button>
                        ) : repo.indexingStatus === 'indexing' ? (
                          <button className="btn btn-secondary btn-sm" disabled>
                            <Loader2 size={14} className="spin" />
                            <span>Indexing...</span>
                          </button>
                        ) : (
                          <button className="btn btn-secondary btn-sm" onClick={() => handleReindex(repo)}>
                            <RefreshCw size={14} />
                            <span>Re-index</span>
                          </button>
                        )}
                        <button className="btn btn-ghost btn-sm btn-danger" onClick={() => handleDisconnectRepo(repo.id)} aria-label="Disconnect repository">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </section>

          <section className="dashboard-section" aria-labelledby="prs-heading">
            <div className="section-header">
              <h2 id="prs-heading">
                <GitPullRequest size={20} />
                Recent Pull Requests
              </h2>
            </div>

            <div className="empty-state">
              <GitPullRequest size={48} />
              <h3>No pull requests yet</h3>
              <p>Open a PR on a connected repository to see AI code reviews here</p>
            </div>
          </section>
        </main>

        {showConnectModal && (
          <div className="modal-overlay" onClick={() => setShowConnectModal(false)} role="dialog" aria-modal="true" aria-labelledby="connect-modal-title">
            <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
              <div className="modal-header">
                <h2 id="connect-modal-title">
                  <Plus size={20} />
                  Connect Repository
                </h2>
                <button className="modal-close" onClick={() => setShowConnectModal(false)} aria-label="Close">
                  <X size={20} />
                </button>
              </div>

              {githubReposLoading ? (
                <div className="modal-body loading">
                  <Loader2 size={32} className="spinner" />
                  <p>Loading your GitHub repositories...</p>
                </div>
              ) : githubRepos.length === 0 ? (
                <div className="modal-body empty">
                  <FolderGit2 size={48} />
                  <h3>No repositories found</h3>
                  <p>Make sure your GitHub account is connected and has repositories</p>
                </div>
              ) : (
                <div className="modal-body">
                  <div className="modal-search">
                    <Search size={18} />
                    <input
                      type="text"
                      placeholder="Search repositories..."
                      className="search-input"
                      value={githubSearch}
                      onChange={(e) => setGithubSearch(e.target.value)}
                    />
                  </div>
                  <div className="github-repos-list">
                    {filteredGithubRepos.map(repo => {
                      const isConnected = repos.some(r => r.githubRepoId === repo.githubRepoId)
                      return (
                        <div key={repo.githubRepoId} className={`github-repo-item ${isConnected ? 'connected' : ''}`}>
                          <div className="repo-item-info">
                            <div className="repo-item-icon">
                              <FileCode size={20} />
                            </div>
                            <div>
                              <span className="repo-item-name" title={repo.fullName}>
                                <RepoName fullName={repo.fullName} />
                              </span>
                              <span className="repo-item-meta">{repo.language} • {repo.isPrivate ? 'Private' : 'Public'}</span>
                            </div>
                          </div>
                          <div className="repo-item-action">
                            {isConnected ? (
                              <span className="connected-badge">
                                <CheckCircle size={14} />
                                Connected
                              </span>
                            ) : connecting === repo.githubRepoId ? (
                              <Loader2 size={18} className="spin" />
                            ) : (
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() => handleConnectRepo(repo)}
                                disabled={connecting !== null}
                              >
                                Connect
                              </button>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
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
      </div>
    </>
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