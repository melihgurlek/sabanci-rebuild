import { useState, useEffect } from 'react'
import { X, Key, Server, CheckCircle2, AlertCircle, Loader2, Eye, EyeOff } from 'lucide-react'
import { getSettings, updateSettings, checkHealth } from '../utils/api'
import './SettingsModal.css'

export default function SettingsModal({ onClose }) {
  const [apiKey, setApiKey] = useState('')
  const [backendUrl, setBackendUrl] = useState(localStorage.getItem('nb_backend_url') || 'http://localhost:8000')
  const [showKey, setShowKey] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(null)
  const [health, setHealth] = useState(null)
  const [loadingHealth, setLoadingHealth] = useState(false)

  useEffect(() => {
    getSettings()
      .then(s => {
        if (s.deepseek_api_key_set) {
          setApiKey('')  // don't show masked key in input
        }
      })
      .catch(() => {})
  }, [])

  const handleCheckHealth = async () => {
    setLoadingHealth(true)
    setHealth(null)
    try {
      const h = await checkHealth()
      setHealth({ ok: true, ...h })
    } catch {
      setHealth({ ok: false })
    } finally {
      setLoadingHealth(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const payload = {}
      if (apiKey) payload.deepseek_api_key = apiKey
      await updateSettings(payload)
      if (backendUrl) localStorage.setItem('nb_backend_url', backendUrl)
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel">
        <div className="modal-header">
          <h2 className="modal-title">Settings</h2>
          <button className="modal-close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* DeepSeek API */}
          <section className="settings-section">
            <div className="settings-section-icon">
              <Key size={16} color="var(--teal-700)" />
            </div>
            <div className="settings-section-content">
              <h3 className="settings-section-title">DeepSeek API</h3>
              <p className="settings-section-desc">
                Used for AI-generated clinical reports and the chat assistant.
                Get your key at <a href="https://platform.deepseek.com" target="_blank" rel="noreferrer" className="settings-link">platform.deepseek.com</a>.
              </p>
              <div className="settings-input-wrap">
                <input
                  type={showKey ? 'text' : 'password'}
                  className="form-input"
                  placeholder="sk-…  (leave blank to keep existing)"
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                  style={{ paddingRight: 36 }}
                />
                <button
                  className="settings-eye-btn"
                  onClick={() => setShowKey(s => !s)}
                  type="button"
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              <p className="settings-hint">
                The key is sent to the backend and stored in memory. It is never exposed in the frontend.
              </p>
            </div>
          </section>

          {/* Backend URL */}
          <section className="settings-section">
            <div className="settings-section-icon">
              <Server size={16} color="var(--teal-700)" />
            </div>
            <div className="settings-section-content">
              <h3 className="settings-section-title">Backend URL</h3>
              <p className="settings-section-desc">
                The URL where the NeuroBridge FastAPI server is running.
              </p>
              <input
                type="text"
                className="form-input"
                value={backendUrl}
                onChange={e => setBackendUrl(e.target.value)}
                placeholder="http://localhost:8000"
              />

              <div className="settings-health-row">
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={handleCheckHealth}
                  disabled={loadingHealth}
                >
                  {loadingHealth ? <Loader2 size={12} className="spin" /> : null}
                  Check connection
                </button>
                {health && (
                  <div className={`health-result ${health.ok ? 'ok' : 'err'}`}>
                    {health.ok ? (
                      <>
                        <CheckCircle2 size={13} />
                        Connected · Device: {health.device} · Models: {health.models_loaded?.join(', ') || 'none'}
                        {health.deepseek_configured && ' · DeepSeek ✓'}
                      </>
                    ) : (
                      <>
                        <AlertCircle size={13} />
                        Cannot reach backend. Make sure it's running on port 8000.
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Model Info */}
          <section className="settings-section">
            <div className="settings-section-content" style={{ paddingLeft: 0 }}>
              <h3 className="settings-section-title" style={{ marginBottom: 10 }}>Model Information</h3>
              <div className="model-info-grid">
                <div className="model-info-card">
                  <div className="model-info-name">Alzheimer Staging</div>
                  <div className="model-info-detail">EfficientNet-B3 · 4 classes</div>
                  <div className="model-info-classes">
                    {['Mild Demented', 'Moderate Demented', 'Non Demented', 'Very Mild Demented'].map(c => (
                      <span key={c} className="model-class-tag">{c}</span>
                    ))}
                  </div>
                </div>
                <div className="model-info-card">
                  <div className="model-info-name">Brain Tumor Classification</div>
                  <div className="model-info-detail">EfficientNet-B3 · 4 classes</div>
                  <div className="model-info-classes">
                    {['Glioma', 'Meningioma', 'No Tumor', 'Pituitary'].map(c => (
                      <span key={c} className="model-class-tag">{c}</span>
                    ))}
                  </div>
                </div>
              </div>
              <p className="settings-hint">
                Inference uses MC Dropout (20 passes) + Test-Time Augmentation (5 views) for uncertainty estimation.
                Explainability via Grad-CAM on the final EfficientNet block.
              </p>
            </div>
          </section>
        </div>

        <div className="modal-footer">
          {error && (
            <div className="alert alert-error" style={{ fontSize: 11, flex: 1 }}>
              <AlertCircle size={12} /> {error}
            </div>
          )}
          {saved && (
            <div className="alert alert-success" style={{ fontSize: 11, flex: 1 }}>
              <CheckCircle2 size={12} /> Settings saved successfully.
            </div>
          )}
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? <><span className="spinner" /> Saving…</> : 'Save Settings'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
