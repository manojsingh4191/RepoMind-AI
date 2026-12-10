import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, AlertCircle, CheckCircle, Loader2, Lock } from 'lucide-react'
import './ConfirmModal.css'

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm',
  message,
  type = 'confirm', // 'confirm' | 'alert' | 'danger'
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  confirmLoading = false,
  variant = 'default', // 'default' | 'danger'
  showPasswordInput = false,
  passwordValue = '',
  onPasswordChange = () => {},
}) {
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [isOpen])

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') onClose()
    if (e.key === 'Enter' && !confirmLoading) onConfirm()
  }

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onConfirm, onClose])

  // Early return AFTER all hooks to keep hook order stable across renders
  if (!isOpen) return null

  const iconMap = {
    confirm: AlertCircle,
    alert: AlertCircle,
    danger: AlertCircle,
  }

  const Icon = iconMap[type]

  const isAlert = type === 'alert'

  return createPortal(
    <div className="confirm-modal-overlay" onClick={onClose}>
      <div className={`confirm-modal confirm-modal--${variant}`} onClick={(e) => e.stopPropagation()}>
        <div className="confirm-modal__header">
          <Icon size={24} className="confirm-modal__icon" />
          <h3 className="confirm-modal__title">{title}</h3>
          <button className="confirm-modal__close" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="confirm-modal__body">
          <p className="confirm-modal__message">{message}</p>
          {showPasswordInput && (
            <div className="confirm-modal__password-input">
              <label className="confirm-modal__password-label">Current Password</label>
              <div className="confirm-modal__password-wrapper">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={passwordValue}
                  onChange={onPasswordChange}
                  className="confirm-modal__password-field"
                  placeholder="Enter your password to confirm"
                  autoFocus
                  disabled={confirmLoading}
                />
                <button
                  type="button"
                  className="confirm-modal__password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  disabled={confirmLoading}
                >
                  {showPassword ? <Lock size={18} className="locked" /> : <Lock size={18} />}
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="confirm-modal__footer">
          {isAlert ? (
            <button
              className="btn btn-primary confirm-modal__btn confirm-modal__btn--confirm"
              onClick={() => { onConfirm(); onClose(); }}
              disabled={confirmLoading}
            >
              {confirmLoading ? <Loader2 size={16} className="spin" /> : confirmText}
            </button>
          ) : (
            <>
              <button
                className="btn btn-ghost confirm-modal__btn"
                onClick={onClose}
                disabled={confirmLoading}
              >
                {cancelText}
              </button>
              <button
                className={`btn ${variant === 'danger' ? 'btn-danger-solid' : 'btn-primary'} confirm-modal__btn confirm-modal__btn--confirm`}
                onClick={() => { onConfirm(); onClose(); }}
                disabled={confirmLoading}
              >
                {confirmLoading ? <Loader2 size={16} className="spin" /> : confirmText}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}

export default ConfirmModal