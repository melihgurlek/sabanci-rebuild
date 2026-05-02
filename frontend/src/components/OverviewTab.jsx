import { useState, useRef, useEffect, useCallback } from 'react'
import { Upload, RotateCcw, Trash2, AlertTriangle, ChevronRight, Brain } from 'lucide-react'
import { usePatients } from '../context/usePatients'
import { analyzeImage } from '../utils/api'
import './OverviewTab.css'

const CANCER_OPTIONS = [] // keep to avoid breaking imports if any, or just remove

export default function OverviewTab() {
  const { selectedPatient, setAnalysisResult } = usePatients()
  const [analysisType, setAnalysisType] = useState('tumor')
  const [mriFile, setMriFile] = useState(null)
  const [mriPreview, setMriPreview] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [includeGradCam, setIncludeGradCam] = useState(false)
  const [error, setError] = useState(null)
  const [analysisResult, setResult] = useState(null)
  const fileInputRef = useRef()
  const patientId = selectedPatient?.id

  const syncPatient = useCallback(() => {
    if (!selectedPatient) return
    setMriPreview(selectedPatient.mriImages?.[analysisType] || null)
    setResult(selectedPatient.analyses?.[analysisType] || null)
    setMriFile(null)
    setError(null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patientId, analysisType])

  // Sync form state when patient/type changes — intentional setState in effect
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { syncPatient() }, [syncPatient])

  const handleFileSelect = (file) => {
    if (!file || !file.type.startsWith('image/')) return
    setMriFile(file)
    setResult(null)
    setError(null)
    const reader = new FileReader()
    reader.onload = (e) => setMriPreview(e.target.result)
    reader.readAsDataURL(file)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    handleFileSelect(e.dataTransfer.files[0])
  }

  const handleAnalyze = async () => {
    if (!mriFile) return
    setAnalyzing(true)
    setError(null)
    try {
      const result = await analyzeImage(mriFile, analysisType, selectedPatient.id, includeGradCam)
      setResult(result)
      setAnalysisResult(selectedPatient.id, analysisType, result, mriPreview)
    } catch (err) {
      setError(err.message)
    } finally {
      setAnalyzing(false)
    }
  }

  const handleClear = () => {
    setMriFile(null)
    setMriPreview(null)
    setResult(null)
    setError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    setAnalysisResult(selectedPatient.id, analysisType, null, null)
  }

  const confidenceColor = analysisResult
    ? analysisResult.uncertainty_level === 'high' ? '#16a34a'
      : analysisResult.uncertainty_level === 'moderate' ? '#f59e0b'
      : '#ef4444'
    : null

  return (
    <div className="overview-root">
      {/* Analysis type toggle */}
      <div className="analysis-type-toggle">
        <button
          className={`analysis-type-btn${analysisType === 'tumor' ? ' active' : ''}`}
          onClick={() => setAnalysisType('tumor')}
        >
          Brain Tumor Analysis
        </button>
        <button
          className={`analysis-type-btn${analysisType === 'alzheimer' ? ' active' : ''}`}
          onClick={() => setAnalysisType('alzheimer')}
        >
          Dementia &amp; Alzheimer's
        </button>
      </div>


      {/* MRI Analysis */}
      <div className="card mri-card">
        <div className="card-title">
          Brain MRI Analysis
          <div className="mri-actions">
            {mriPreview && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', color: 'var(--gray-600)', marginRight: '8px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={includeGradCam} onChange={e => setIncludeGradCam(e.target.checked)} />
                  Include Grad-CAM
                </label>
                {mriFile && (
                  <button className="btn btn-primary btn-sm" onClick={handleAnalyze} disabled={analyzing}>
                    {analyzing ? <><span className="spinner" /> Analyzing…</> : 'Analyze'}
                  </button>
                )}
                <button className="btn btn-secondary btn-sm" onClick={() => fileInputRef.current?.click()}>
                  <RotateCcw size={12} /> Change
                </button>
                <button className="btn btn-danger btn-sm" onClick={handleClear}>
                  <Trash2 size={12} /> Delete
                </button>
              </>
            )}
          </div>
        </div>

        <div className="alert alert-warning" style={{ marginBottom: 10, fontSize: 11 }}>
          <AlertTriangle size={13} />
          For research purposes only — not a clinical diagnosis. Requires NeuroBridge backend to be running.
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: 10, fontSize: 11 }}>
            <AlertTriangle size={13} />
            Analysis failed — {error}
          </div>
        )}

        <div className="mri-panel">
          {/* Left: image */}
          <div className="mri-image-area">
            {mriPreview ? (
              <img src={mriPreview} alt="MRI scan" className="mri-image" />
            ) : (
              <div
                className="mri-dropzone"
                onDrop={handleDrop}
                onDragOver={e => e.preventDefault()}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={28} color="var(--slate-400)" />
                <div className="mri-dropzone-text">
                  <strong>Upload MRI scan</strong>
                  <span>Drag & drop or click to browse</span>
                  <span>PNG, JPG, JPEG supported</span>
                </div>
              </div>
            )}
          </div>

          {/* Right: results */}
          <div className="mri-results-area">
            {analyzing ? (
              <div className="mri-result-placeholder">
                <span className="spinner spinner-dark" style={{ width: 22, height: 22, borderWidth: 3 }} />
                <p>Running NeuroBridge models…<br /><small>MC Dropout + TTA inference</small></p>
              </div>
            ) : analysisResult ? (
              <div className="mri-result-card">
                <div className="mri-result-type">
                  {analysisType === 'tumor' ? 'Tumor Classification' : 'Alzheimer Staging'}
                </div>

                <div className="mri-result-prediction">
                  {analysisResult.prediction}
                </div>

                <div className="mri-result-row">
                  <span className="mri-result-label">Confidence</span>
                  <div className="confidence-bar-wrap">
                    <div
                      className="confidence-bar"
                      style={{ width: `${(analysisResult.confidence * 100).toFixed(0)}%`, background: confidenceColor }}
                    />
                  </div>
                  <span className="mri-result-value">{(analysisResult.confidence * 100).toFixed(1)}%</span>
                </div>

                <div className="mri-result-row">
                  <span className="mri-result-label">Uncertainty</span>
                  <span
                    className="uncertainty-badge"
                    style={{ background: confidenceColor + '22', color: confidenceColor }}
                  >
                    {analysisResult.uncertainty_level} confidence
                  </span>
                </div>

                <div className="mri-result-divider" />

                <div className="mri-result-probs">
                  {Object.entries(analysisResult.all_probs).map(([cls, prob]) => (
                    <div key={cls} className="prob-row">
                      <span className={`prob-label${cls === analysisResult.prediction ? ' active' : ''}`}>
                        {cls}
                      </span>
                      <div className="prob-bar-wrap">
                        <div
                          className="prob-bar"
                          style={{
                            width: `${(prob * 100).toFixed(0)}%`,
                            background: cls === analysisResult.prediction ? 'var(--teal-600)' : 'var(--cream-300)',
                          }}
                        />
                      </div>
                      <span className="prob-value">{(prob * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>

                <div className="mri-result-hint">
                  <ChevronRight size={12} />
                  Click "Detailed Analysis" tab for Grad-CAM &amp; report
                </div>
              </div>
            ) : (
              <div className="mri-result-placeholder">
                <Brain size={30} color="var(--slate-300)" />
                <p>Ready to analyze<br /><small>Click 'Analyze' to run the NeuroBridge models</small></p>
              </div>
            )}
          </div>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={e => handleFileSelect(e.target.files[0])}
      />
    </div>
  )
}
