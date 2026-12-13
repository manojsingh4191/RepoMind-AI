import { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { api } from '../services/api'
import { ConfirmModal } from '../components/ConfirmModal'
import {
  User, Mail, Phone, Link, Globe, FolderGit2, Lock, Key,
  Palette, Trash2, AlertTriangle, CheckCircle, X, Loader2,
  Eye, EyeOff, Bell, Shield, Settings, Save, UserCheck, LogOut
} from 'lucide-react'
import './ProfileModal.css'

export default function ProfileModal({ isOpen, onClose, initialTab = 'profile' }) {
  const { user, logout, refreshUser } = useAuth()
  const [activeTab, setActiveTab] = useState(initialTab)
  const navigate = useNavigate()
  const [profileData, setProfileData] = useState({
    name: '',
    phone: '',
    bio: '',
    linkedinUrl: '',
    portfolioUrl: '',
  })
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  })
  const [newPasswordData, setNewPasswordData] = useState({
    newPassword: '',
    confirmPassword: '',
  })
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [confirmState, setConfirmState] = useState(null)
  const [deletePassword, setDeletePassword] = useState('')

  // Load profile data (and reset to the requested tab) when modal opens
  useEffect(() => {
    if (isOpen && user) {
      setActiveTab(initialTab)
      setProfileData({
        name: user.name || '',
        phone: user.phone || '',
        bio: user.bio || '',
        linkedinUrl: user.linkedinUrl || '',
        portfolioUrl: user.portfolioUrl || '',
      })
      setError('')
      setSuccess('')

      // Check for GitHub linking success redirect
      const searchParams = new URLSearchParams(window.location.search)
      if (searchParams.get('linked') === 'github' && searchParams.get('tab') === 'accounts') {
        refreshUser()
        // Clean up URL
        window.history.replaceState({}, document.title, window.location.pathname)
      }
    }
  }, [isOpen, user, initialTab])

  // Early return AFTER all hooks to keep hook order stable across renders
  if (!isOpen) return null

  // Password visibility toggles
  const togglePassword = (field) => {
    if (field === 'current') setShowPassword(!showPassword)
    else if (field === 'new') setShowNewPassword(!showNewPassword)
    else if (field === 'confirm') setShowConfirmPassword(!showConfirmPassword)
  }

  // Profile validation
  const validateProfile = () => {
    const nameLen = profileData.name?.length || 0
    if (!profileData.name || nameLen < 2) {
      return 'Name must be at least 2 characters'
    }
    if (nameLen > 100) {
      return 'Name cannot exceed 100 characters'
    }
    const phoneLen = profileData.phone?.length || 0
    if (profileData.phone && phoneLen > 20) {
      return 'Phone number cannot exceed 20 characters'
    }
    const bioLen = profileData.bio?.length || 0
    if (profileData.bio && bioLen > 500) {
      return 'Bio cannot exceed 500 characters'
    }
    if (profileData.linkedinUrl && !isValidUrl(profileData.linkedinUrl)) {
      return 'Please enter a valid LinkedIn URL'
    }
    if (profileData.portfolioUrl && !isValidUrl(profileData.portfolioUrl)) {
      return 'Please enter a valid portfolio URL'
    }
    return null
  }

  const isValidUrl = (string) => {
    try {
      new URL(string)
      return true
    } catch (_) {
      return false
    }
  }

  // Password validation
  const validatePassword = (isSetPassword = false) => {
    const data = isSetPassword ? newPasswordData : passwordData
    if (!data.newPassword || data.newPassword.length < 8) {
      return 'Password must be at least 8 characters'
    }
    if (data.newPassword.length > 128) {
      return 'Password cannot exceed 128 characters'
    }
    if (data.newPassword !== data.confirmPassword) {
      return 'Passwords do not match'
    }
    if (!isSetPassword && !data.currentPassword) {
      return 'Current password is required'
    }
    return null
  }

  // Handlers
  const handleProfileChange = (e) => {
    const { name, value } = e.target
    setProfileData(prev => ({ ...prev, [name]: value }))
  }

  const handlePasswordChange = (e) => {
    const { name, value } = e.target
    setPasswordData(prev => ({ ...prev, [name]: value }))
  }

  const handleNewPasswordChange = (e) => {
    const { name, value } = e.target
    setNewPasswordData(prev => ({ ...prev, [name]: value }))
  }

  const handleDeletePasswordChange = (e) => {
    setDeletePassword(e.target.value)
  }

  const handleLogout = async () => {
    await logout()
    onClose()
    navigate('/login', { replace: true })
  }

  const saveProfile = async () => {
    const validationError = validateProfile()
    if (validationError) {
      setError(validationError)
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await api.put('/auth/profile', profileData)
      if (response.success) {
        setSuccess('Profile updated successfully!')
        await refreshUser()
      } else {
        setError(response.message || 'Failed to update profile')
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  const changePassword = async () => {
    const validationError = validatePassword(false)
    if (validationError) {
      setError(validationError)
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await api.put('/auth/password', {
        currentPassword: passwordData.currentPassword,
        newPassword: passwordData.newPassword,
      })
      if (response.success) {
        setSuccess('Password changed successfully!')
        setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' })
      } else {
        setError(response.message || 'Failed to change password')
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to change password')
    } finally {
      setSaving(false)
    }
  }

  const setPassword = async () => {
    const validationError = validatePassword(true)
    if (validationError) {
      setError(validationError)
      return
    }

    setSaving(true)
    setError('')
    setSuccess('')

    try {
      const response = await api.post('/auth/password', {
        newPassword: newPasswordData.newPassword,
      })
      if (response.success) {
        setSuccess('Password set successfully! You can now log in with email and password.')
        setNewPasswordData({ newPassword: '', confirmPassword: '' })
        await refreshUser()
      } else {
        setError(response.message || 'Failed to set password')
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to set password')
    } finally {
      setSaving(false)
    }
  }

  const handleDisconnectGitHub = () => {
    setConfirmState({
      type: 'danger',
      title: 'Disconnect GitHub Account',
      message: 'Are you sure you want to disconnect your GitHub account? You will need to set a password first if you haven\'t already.',
      onConfirm: async () => {
        setSaving(true)
        setError('')
        try {
          const response = await api.post('/auth/disconnect-github')
          if (response.success) {
            setSuccess('GitHub account disconnected successfully!')
            await refreshUser()
          } else {
            setError(response.message || 'Failed to disconnect GitHub')
          }
        } catch (err) {
          setError(err.response?.data?.message || 'Failed to disconnect GitHub')
        } finally {
          setSaving(false)
        }
      },
      confirmText: 'Disconnect',
      variant: 'danger',
    })
  }

  const handleLinkGitHub = () => {
    const apiUrl = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
    window.location.href = `${apiUrl}/api/auth/github?link=true`
  }

  const handleDeleteAccount = () => {
    if (!user?.hasPassword) {
      setError('OAuth-only accounts cannot be deleted via this method. Please contact support.')
      return
    }

    setConfirmState({
      type: 'danger',
      title: 'Delete Account',
      message: 'This action is irreversible. All your data, repositories, and settings will be permanently deleted. Please enter your password below to confirm.',
      onConfirm: () => {}, // We'll handle this separately with the password input
      confirmText: 'Delete Account',
      variant: 'danger',
      showPasswordInput: true,
      passwordValue: deletePassword,
      onPasswordChange: handleDeletePasswordChange,
    })
  }

  const confirmDeleteAccount = async () => {
    if (!deletePassword) {
      setError('Please enter your password to confirm')
      return
    }

    setSaving(true)
    setError('')

    try {
      const response = await api.delete('/auth/account', { password: deletePassword })
      if (response.success) {
        // Clear auth and redirect to login
        setConfirmState(null)
        onClose()
        // The logout will be handled by the context
      } else {
        setError(response.message || 'Failed to delete account')
        if (response.code === 'INVALID_PASSWORD') {
          setConfirmState(prev => ({
            ...prev,
            message: 'Incorrect password. Please try again.',
          }))
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete account')
      if (err.response?.data?.code === 'INVALID_PASSWORD') {
        setConfirmState(prev => ({
          ...prev,
          message: 'Incorrect password. Please try again.',
        }))
      }
    } finally {
      setSaving(false)
    }
  }

  // Handle confirm modal with password input
  const handleConfirmAction = () => {
    if (confirmState?.showPasswordInput) {
      confirmDeleteAccount()
    } else if (confirmState?.onConfirm) {
      confirmState.onConfirm()
    }
    setConfirmState(null)
  }

  const tabs = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'accounts', label: 'Accounts', icon: FolderGit2 },
    { id: 'themes', label: 'Themes', icon: Palette },
    { id: 'danger', label: 'Danger Zone', icon: AlertTriangle },
  ]

  return createPortal(
    <div className="profile-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="profile-modal-title">
      <div className="profile-modal" onClick={e => e.stopPropagation()}>
        <div className="profile-modal__header">
          <h2 id="profile-modal-title" className="profile-modal__title">Account Center</h2>
          <button className="profile-modal__close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="profile-modal__tabs" role="tablist">
          {tabs.map(tab => {
            const Icon = tab.icon
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                aria-controls={`${tab.id}-panel`}
                id={`${tab.id}-tab`}
                className={`profile-modal__tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon size={16} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        <div className="profile-modal__content">
          {error && (
            <div className="profile-modal__alert profile-modal__alert--error" role="alert">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="profile-modal__alert profile-modal__alert--success" role="status">
              <CheckCircle size={16} />
              <span>{success}</span>
            </div>
          )}

          {/* Profile Tab */}
          {activeTab === 'profile' && (
            <div className="profile-modal__panel" role="tabpanel" id="profile-panel" aria-labelledby="profile-tab">
              <h3 className="profile-modal__panel-title">Profile Overview & Edit</h3>
              <p className="profile-modal__panel-description">
                Manage your public profile information. Changes are saved instantly.
              </p>

              <div className="profile-modal__fields">
                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <User size={16} />
                    <span>Name *</span>
                  </label>
                  <input
                    type="text"
                    name="name"
                    value={profileData.name || ''}
                    onChange={handleProfileChange}
                    className="profile-modal__input"
                    placeholder="Your full name"
                    maxLength={100}
                    disabled={saving}
                  />
                </div>

                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <Mail size={16} />
                    <span>Email (read-only)</span>
                  </label>
                  <input
                    type="email"
                    value={user?.email || ''}
                    className="profile-modal__input profile-modal__input--readonly"
                    readOnly
                  />
                </div>

                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <Phone size={16} />
                    <span>Phone</span>
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    value={profileData.phone || ''}
                    onChange={handleProfileChange}
                    className="profile-modal__input"
                    placeholder="+1 (555) 000-0000"
                    maxLength={20}
                    disabled={saving}
                  />
                </div>

                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <User size={16} />
                    <span>Bio / Description</span>
                  </label>
                  <textarea
                    name="bio"
                    value={profileData.bio || ''}
                    onChange={handleProfileChange}
                    className="profile-modal__textarea"
                    placeholder="Tell us about yourself..."
                    maxLength={500}
                    rows={4}
                    disabled={saving}
                  />
                  <span className="profile-modal__field-hint">
                    {(profileData.bio?.length || 0)}/500 characters
                  </span>
                </div>

                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <Link size={16} />
                    <span>LinkedIn URL</span>
                  </label>
                  <input
                    type="url"
                    name="linkedinUrl"
                    value={profileData.linkedinUrl || ''}
                    onChange={handleProfileChange}
                    className="profile-modal__input"
                    placeholder="https://linkedin.com/in/yourprofile"
                    disabled={saving}
                  />
                </div>

                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <Globe size={16} />
                    <span>Portfolio / Website URL</span>
                  </label>
                  <input
                    type="url"
                    name="portfolioUrl"
                    value={profileData.portfolioUrl || ''}
                    onChange={handleProfileChange}
                    className="profile-modal__input"
                    placeholder="https://yourportfolio.com"
                    disabled={saving}
                  />
                </div>

                <div className="profile-modal__field-group">
                  <label className="profile-modal__label">
                    <FolderGit2 size={16} />
                    <span>GitHub Username (read-only)</span>
                  </label>
                  <input
                    type="text"
                    value={user?.githubUsername || 'Not connected'}
                    className="profile-modal__input profile-modal__input--readonly"
                    readOnly
                  />
                </div>
              </div>

              <div className="profile-modal__actions">
                <button
                  className="btn btn-primary"
                  onClick={saveProfile}
                  disabled={saving}
                >
                  {saving ? (
                    <>
                      <Loader2 size={16} className="spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save size={16} />
                      <span>Save Changes</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Security Tab */}
          {activeTab === 'security' && (
            <div className="profile-modal__panel" role="tabpanel" id="security-panel" aria-labelledby="security-tab">
              <h3 className="profile-modal__panel-title">Security & Password</h3>
              <p className="profile-modal__panel-description">
                Manage your account password and authentication methods.
              </p>

              {!user?.hasPassword ? (
                <div className="profile-modal__set-password">
                  <div className="profile-modal__notice">
                    <UserCheck size={20} />
                    <div>
                      <h4>No password set</h4>
                      <p>Your account uses GitHub OAuth only. Set a password to also log in with email and password.</p>
                    </div>
                  </div>

                  <div className="profile-modal__fields">
                    <div className="profile-modal__field-group">
                      <label className="profile-modal__label">
                        <Lock size={16} />
                        <span>New Password *</span>
                      </label>
                      <div className="profile-modal__password-input">
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          name="newPassword"
                          value={newPasswordData.newPassword}
                          onChange={handleNewPasswordChange}
                          className="profile-modal__input"
                          placeholder="At least 8 characters"
                          maxLength={128}
                          disabled={saving}
                        />
                        <button
                          type="button"
                          className="profile-modal__password-toggle"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                        >
                          {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    <div className="profile-modal__field-group">
                      <label className="profile-modal__label">
                        <Lock size={16} />
                        <span>Confirm Password *</span>
                      </label>
                      <div className="profile-modal__password-input">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          name="confirmPassword"
                          value={newPasswordData.confirmPassword}
                          onChange={handleNewPasswordChange}
                          className="profile-modal__input"
                          placeholder="Confirm your password"
                          maxLength={128}
                          disabled={saving}
                        />
                        <button
                          type="button"
                          className="profile-modal__password-toggle"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        >
                          {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="profile-modal__actions">
                    <button
                      className="btn btn-primary"
                      onClick={setPassword}
                      disabled={saving}
                    >
                      {saving ? (
                        <>
                          <Loader2 size={16} className="spin" />
                          <span>Setting Password...</span>
                        </>
                      ) : (
                        <>
                          <Key size={16} />
                          <span>Set Password</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="profile-modal__change-password">
                  <div className="profile-modal__notice">
                    <Shield size={20} />
                    <div>
                      <h4>Password protection enabled</h4>
                      <p>You can log in with either GitHub or your email and password.</p>
                    </div>
                  </div>

                  <div className="profile-modal__fields">
                    <div className="profile-modal__field-group">
                      <label className="profile-modal__label">
                        <Lock size={16} />
                        <span>Current Password *</span>
                      </label>
                      <div className="profile-modal__password-input">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          name="currentPassword"
                          value={passwordData.currentPassword}
                          onChange={handlePasswordChange}
                          className="profile-modal__input"
                          placeholder="Enter current password"
                          disabled={saving}
                        />
                        <button
                          type="button"
                          className="profile-modal__password-toggle"
                          onClick={() => setShowPassword(!showPassword)}
                        >
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    <div className="profile-modal__field-group">
                      <label className="profile-modal__label">
                        <Key size={16} />
                        <span>New Password *</span>
                      </label>
                      <div className="profile-modal__password-input">
                        <input
                          type={showNewPassword ? 'text' : 'password'}
                          name="newPassword"
                          value={passwordData.newPassword}
                          onChange={handlePasswordChange}
                          className="profile-modal__input"
                          placeholder="At least 8 characters"
                          maxLength={128}
                          disabled={saving}
                        />
                        <button
                          type="button"
                          className="profile-modal__password-toggle"
                          onClick={() => setShowNewPassword(!showNewPassword)}
                        >
                          {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    <div className="profile-modal__field-group">
                      <label className="profile-modal__label">
                        <Key size={16} />
                        <span>Confirm New Password *</span>
                      </label>
                      <div className="profile-modal__password-input">
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          name="confirmPassword"
                          value={passwordData.confirmPassword}
                          onChange={handlePasswordChange}
                          className="profile-modal__input"
                          placeholder="Confirm new password"
                          maxLength={128}
                          disabled={saving}
                        />
                        <button
                          type="button"
                          className="profile-modal__password-toggle"
                          onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        >
                          {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="profile-modal__actions">
                    <button
                      className="btn btn-primary"
                      onClick={changePassword}
                      disabled={saving}
                    >
                      {saving ? (
                        <>
                          <Loader2 size={16} className="spin" />
                          <span>Changing Password...</span>
                        </>
                      ) : (
                        <>
                          <Save size={16} />
                          <span>Change Password</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Connected Accounts Tab */}
          {activeTab === 'accounts' && (
            <div className="profile-modal__panel" role="tabpanel" id="accounts-panel" aria-labelledby="accounts-tab">
              <h3 className="profile-modal__panel-title">Connected Accounts</h3>
              <p className="profile-modal__panel-description">
                Manage your linked OAuth accounts and integrations.
              </p>

              <div className="profile-modal__account-cards">
                {/* GitHub Card */}
                <div className={`profile-modal__account-card ${user?.githubId ? 'connected' : ''}`}>
                  <div className="profile-modal__account-header">
                    <div className="profile-modal__account-icon github">
                      <FolderGit2 size={24} />
                    </div>
                    <div className="profile-modal__account-info">
                      <h4>GitHub</h4>
                      <p>
                        {user?.githubId ? (
                          <>
                            Connected as <strong>@{user.githubUsername}</strong>
                          </>
                        ) : (
                          'Not connected'
                        )}
                      </p>
                    </div>
                    <span className={`profile-modal__account-badge ${user?.githubId ? 'connected' : 'disconnected'}`}>
                      {user?.githubId ? 'Connected' : 'Not Connected'}
                    </span>
                  </div>

                  <div className="profile-modal__account-actions">
                    {user?.githubId ? (
                      <button
                        className="btn btn-ghost btn-danger"
                        onClick={handleDisconnectGitHub}
                        disabled={saving}
                      >
                        <X size={16} />
                        <span>Disconnect GitHub</span>
                      </button>
                    ) : (
                      <button
                        className="btn btn-primary"
                        onClick={handleLinkGitHub}
                        disabled={saving}
                      >
                        <FolderGit2 size={16} />
                        <span>Connect GitHub</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Session / Log Out Card */}
                <div className="profile-modal__account-card">
                  <div className="profile-modal__account-header">
                    <div className="profile-modal__account-icon session">
                      <LogOut size={24} />
                    </div>
                    <div className="profile-modal__account-info">
                      <h4>Session</h4>
                      <p>Sign out of your account and end your current session.</p>
                    </div>
                  </div>
                  <div className="profile-modal__account-actions">
                    <button
                      className="btn btn-danger"
                      onClick={handleLogout}
                      disabled={saving}
                    >
                      <LogOut size={16} />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Themes Tab */}
          {activeTab === 'themes' && (
            <div className="profile-modal__panel" role="tabpanel" id="themes-panel" aria-labelledby="themes-tab">
              <h3 className="profile-modal__panel-title">Themes (Preview)</h3>
              <p className="profile-modal__panel-description">
                Choose your preferred theme. More themes coming soon!
              </p>

              <div className="profile-modal__theme-grid">
                {[
                  { id: 'dark', name: 'Dark', colors: ['#0d1117', '#161b22', '#21262d'], current: true },
                  { id: 'midnight', name: 'Midnight', colors: ['#0a0f1a', '#111827', '#1e293b'], current: false },
                  { id: 'light', name: 'Light', colors: ['#ffffff', '#f3f4f6', '#e5e7eb'], current: false },
                ].map(theme => (
                  <button
                    key={theme.id}
                    className={`profile-modal__theme-card ${theme.current ? 'current' : ''}`}
                    disabled={!theme.current}
                  >
                    <div className="profile-modal__theme-preview">
                      {theme.colors.map((color, i) => (
                        <div key={i} className="profile-modal__theme-color" style={{ background: color }} />
                      ))}
                    </div>
                    <div className="profile-modal__theme-info">
                      <span className="profile-modal__theme-name">{theme.name}</span>
                      {!theme.current && (
                        <span className="profile-modal__theme-badge">Coming Soon</span>
                      )}
                      {theme.current && (
                        <span className="profile-modal__theme-badge current">Current</span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Danger Zone Tab */}
          {activeTab === 'danger' && (
            <div className="profile-modal__panel" role="tabpanel" id="danger-panel" aria-labelledby="danger-tab">
              <h3 className="profile-modal__panel-title">Danger Zone</h3>
              <p className="profile-modal__panel-description">
                Irreversible actions. Please proceed with caution.
              </p>

              <div className="profile-modal__danger-card">
                <div className="profile-modal__danger-icon">
                  <Trash2 size={32} />
                </div>
                <div className="profile-modal__danger-content">
                  <h4>Delete Account</h4>
                  <p>
                    Permanently delete your account and all associated data including repositories,
                    pull requests, analysis history, and settings. This action cannot be undone.
                  </p>
                  {user?.hasPassword ? (
                    <button
                      className="btn btn-danger"
                      onClick={handleDeleteAccount}
                      disabled={saving}
                    >
                      <Trash2 size={16} />
                      <span>Delete Account</span>
                    </button>
                  ) : (
                    <p className="profile-modal__oauth-notice">
                      <AlertTriangle size={16} />
                      <span>OAuth-only accounts cannot be deleted via this method. Please contact support.</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {confirmState && (
        <ConfirmModal
          isOpen={true}
          onClose={() => setConfirmState(null)}
          onConfirm={handleConfirmAction}
          title={confirmState.title}
          message={confirmState.message}
          type={confirmState.type}
          variant={confirmState.variant}
          confirmText={confirmState.confirmText}
          cancelText={confirmState.cancelText}
          confirmLoading={saving}
          showPasswordInput={confirmState.showPasswordInput}
          passwordValue={deletePassword}
          onPasswordChange={handleDeletePasswordChange}
        />
      )}
    </div>,
    document.body
  )
}