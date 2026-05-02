import { useState } from 'react'
import { FileText, Loader2, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { usePatients } from '../context/usePatients'
import { generateReport } from '../utils/api'
import './DetailedAnalysis.css'

function ProbabilityChart({ allProbs, prediction }) {
  const maxProb = Math.max(...Object.values(allProbs))
  return (
    <div className="prob-chart">
      {Object.entries(allProbs).map(([cls, prob]) => {
        const pct = (prob * 100).toFixed(1)
        const isTop = cls === prediction
        return (
          <div key={cls} className="prob-chart-row">
            <div className={`prob-chart-label${isTop ? ' top' : ''}`}>{cls}</div>
            <div className="prob-chart-bar-wrap">
              <div
                className={`prob-chart-bar${isTop ? ' top' : ''}`}
                style={{ width: `${(prob / maxProb) * 100}%` }}
              />
            </div>
            <div className={`prob-chart-pct${isTop ? ' top' : ''}`}>{pct}%</div>
          </div>
        )
      })}
    </div>
  )
}

function UncertaintyGauge({ uncertainty, level }) {
  const pct = Math.min(uncertainty * 200, 100)
  const color = level === 'high' ? '#16a34a' : level === 'moderate' ? '#f59e0b' : '#ef4444'
  const label = level === 'high' ? 'High Confidence' : level === 'moderate' ? 'Moderate Confidence' : 'Low Confidence'
  return (
    <div className="uncertainty-gauge">
      <div className="gauge-row">
        <span className="gauge-label">Model Uncertainty</span>
        <span className="gauge-value" style={{ color }}>{uncertainty.toFixed(4)}</span>
      </div>
      <div className="gauge-bar-track">
        <div
          className="gauge-bar-fill"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
      <div className="gauge-legend">
        <span style={{ color, fontWeight: 600, fontSize: 11 }}>{label}</span>
        <span style={{ fontSize: 10, color: 'var(--slate-400)' }}>
          {level === 'high' ? '(u &lt; 0.05)' : level === 'moderate' ? '(0.05 ≤ u &lt; 0.15)' : '(u ≥ 0.15)'}
        </span>
      </div>
    </div>
  )
}

function AnalysisSection({ analysisType, analysisResult, mriImage, patient, report, onReport }) {
  const [generating, setGenerating] = useState(false)
  const [reportError, setReportError] = useState(null)
  const [expanded, setExpanded] = useState(true)

  const label = analysisType === 'tumor' ? 'Brain Tumor Classification' : 'Alzheimer\'s Disease Staging'
  const confidenceColor = analysisResult.uncertainty_level === 'high' ? '#16a34a'
    : analysisResult.uncertainty_level === 'moderate' ? '#f59e0b' : '#ef4444'

  const handleGenerateReport = async () => {
    setGenerating(true)
    setReportError(null)
    try {
      const res = await generateReport({
        patient_id: patient.id,
        patient_name: patient.name,
        patient_dob: patient.dob,
        patient_sex: patient.sex,
        previous_cancers: patient.previous_cancers || [],
        analysis_type: analysisType,
        prediction: analysisResult.prediction,
        confidence: analysisResult.confidence,
        uncertainty: analysisResult.uncertainty,
        uncertainty_level: analysisResult.uncertainty_level,
        all_probs: analysisResult.all_probs,
      })
      onReport(analysisType, res.report)
    } catch (err) {
      setReportError(err.message)
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="detail-section">
      <div className="detail-section-header" onClick={() => setExpanded(e => !e)}>
        <div className="detail-section-title">
          <span className="detail-type-badge">{label}</span>
          <span className="detail-prediction">{analysisResult.prediction}</span>
          <span
            className="detail-conf-badge"
            style={{ background: confidenceColor + '18', color: confidenceColor }}
          >
            {(analysisResult.confidence * 100).toFixed(1)}% confidence
          </span>
        </div>
        {expanded ? <ChevronUp size={16} color="var(--slate-400)" /> : <ChevronDown size={16} color="var(--slate-400)" />}
      </div>

      {expanded && (
        <div className="detail-section-body">
          {/* Two-column layout: image + chart */}
          <div className="detail-visuals">
            <div className="detail-image-col">
              <div className="detail-image-label">Original MRI</div>
              {mriImage && (
                <img src={mriImage} alt="Original MRI" className="detail-mri-img" />
              )}
            </div>

            {analysisResult.gradcam_b64 && (
              <div className="detail-image-col">
                <div className="detail-image-label">Grad-CAM Heatmap</div>
                <img
                  src={`data:image/png;base64,${analysisResult.gradcam_b64}`}
                  alt="Grad-CAM"
                  className="detail-mri-img"
                />
              </div>
            )}

            <div className="detail-chart-col">
              <div className="detail-image-label">Class Probabilities</div>
              <ProbabilityChart
                allProbs={analysisResult.all_probs}
                prediction={analysisResult.prediction}
              />
              <div style={{ marginTop: 14 }}>
                <UncertaintyGauge
                  uncertainty={analysisResult.uncertainty}
                  level={analysisResult.uncertainty_level}
                />
              </div>

              <div className="detail-meta">
                <div className="detail-meta-row">
                  <span>MC Dropout passes</span><span>20</span>
                </div>
                <div className="detail-meta-row">
                  <span>TTA augmentations</span><span>5</span>
                </div>
                <div className="detail-meta-row">
                  <span>Total inference passes</span><span>25</span>
                </div>
                <div className="detail-meta-row">
                  <span>Model architecture</span><span>EfficientNet-B3</span>
                </div>
              </div>
            </div>
          </div>

          {/* Clinical Report */}
          <div className="detail-report-section">
            <div className="detail-report-header">
              <div className="detail-report-title">
                <FileText size={14} color="var(--teal-700)" />
                AI Clinical Report
              </div>
              <button
                className="btn btn-primary btn-sm"
                onClick={handleGenerateReport}
                disabled={generating}
              >
                {generating ? (
                  <><Loader2 size={12} className="spin" /> Generating…</>
                ) : report ? (
                  'Regenerate Report'
                ) : (
                  'Generate Report'
                )}
              </button>
            </div>

            {reportError && (
              <div className="alert alert-error" style={{ fontSize: 11, marginBottom: 10 }}>
                <AlertTriangle size={12} /> {reportError}
              </div>
            )}

            {report ? (
              <div className="report-content">
                <ReactMarkdown>{report}</ReactMarkdown>
              </div>
            ) : (
              <div className="report-placeholder">
                Click "Generate Report" to create an AI-powered clinical narrative using DeepSeek.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function DetailedAnalysis() {
  const { selectedPatient, setReport } = usePatients()

  if (!selectedPatient) return null

  const analyses = selectedPatient.analyses || {}
  const mriImages = selectedPatient.mriImages || {}
  const reports = selectedPatient.reports || {}

  const hasAny = Object.keys(analyses).some(k => analyses[k])

  if (!hasAny) {
    return (
      <div className="detail-empty">
        <FileText size={36} color="var(--slate-300)" />
        <h3>No analysis yet</h3>
        <p>Go to the <strong>Overview</strong> tab, upload an MRI image, and click <strong>Analyze</strong>.</p>
      </div>
    )
  }

  return (
    <div className="detail-root">
      {['tumor', 'alzheimer'].map(type => {
        const result = analyses[type]
        if (!result) return null
        return (
          <AnalysisSection
            key={type}
            analysisType={type}
            analysisResult={result}
            mriImage={mriImages[type]}
            patient={selectedPatient}
            report={reports[type]}
            onReport={(t, r) => setReport(selectedPatient.id, t, r)}
          />
        )
      })}
    </div>
  )
}
