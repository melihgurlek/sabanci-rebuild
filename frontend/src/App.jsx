import { useState, useEffect } from 'react'
import { PatientProvider } from './context/PatientContext'
import { usePatients } from './context/usePatients'
import Header from './components/Header'
import PatientSidebar from './components/PatientSidebar'
import OverviewTab from './components/OverviewTab'
import DetailedAnalysis from './components/DetailedAnalysis'
import AIAssistant from './components/AIAssistant'
import SettingsModal from './components/SettingsModal'
import { checkHealth } from './utils/api'
import './App.css'

function AppShell() {
  const [activeTab, setActiveTab] = useState('overview')
  const [showSettings, setShowSettings] = useState(false)
  const { selectedPatient, backendOnline, setBackendOnline } = usePatients()

  useEffect(() => {
    checkHealth()
      .then(() => setBackendOnline(true))
      .catch(() => setBackendOnline(false))
  }, [setBackendOnline])

  return (
    <div className="app-root">
      <Header
        onSettingsClick={() => setShowSettings(true)}
        backendOnline={backendOnline}
      />

      <div className="app-body">
        <PatientSidebar />

        <main className="app-main">
          {selectedPatient ? (
            <>
              <nav className="tab-nav">
                {[
                  { id: 'overview', label: 'Overview' },
                  { id: 'detailed', label: 'Detailed Analysis' },
                  { id: 'ai', label: 'AI Assistant' },
                ].map(t => (
                  <button
                    key={t.id}
                    className={`tab-btn${activeTab === t.id ? ' active' : ''}`}
                    onClick={() => setActiveTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </nav>

              <div className="tab-content">
                {activeTab === 'overview' && <OverviewTab />}
                {activeTab === 'detailed' && <DetailedAnalysis />}
                {activeTab === 'ai' && <AIAssistant />}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">
                <svg width="64" height="64" viewBox="0 0 64 64" fill="none">
                  <circle cx="32" cy="32" r="30" stroke="var(--blue-500)" strokeWidth="2" strokeDasharray="4 3" opacity=".4"/>
                  <path d="M22 32a10 10 0 1 1 20 0 10 10 0 0 1-20 0Z" stroke="var(--blue-500)" strokeWidth="1.5" opacity=".6"/>
                  <path d="M32 18v-4M32 50v-4M18 32h-4M50 32h-4" stroke="var(--blue-500)" strokeWidth="1.5" strokeLinecap="round" opacity=".4"/>
                </svg>
              </div>
              <h2>Select or add a patient</h2>
              <p>Choose a patient from the sidebar, or click<br /><strong>+ Add Patient Profile</strong> to get started.</p>
            </div>
          )}
        </main>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  )
}

export default function App() {
  return (
    <PatientProvider>
      <AppShell />
    </PatientProvider>
  )
}
