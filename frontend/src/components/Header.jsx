import { Settings, Wifi, WifiOff } from 'lucide-react'
import { usePatients } from '../context/usePatients'
import './Header.css'

export default function Header({ onSettingsClick, backendOnline }) {
  const { selectedPatient } = usePatients()

  return (
    <header className="header">
      <div className="header-brand">
        <span className="header-logo-dot" />
        <span className="header-brand-name">NeuroBridge</span>
        <span className="header-subtitle">HNSCC CLINICAL DECISION SUPPORT</span>
      </div>

      <div className="header-right">
        <div className={`header-status ${backendOnline ? 'online' : 'offline'}`}>
          {backendOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
          <span>{backendOnline ? 'Backend connected' : 'Backend offline'}</span>
        </div>

        {selectedPatient && (
          <div className="header-patient-badge">
            <span className="header-patient-label">Patient</span>
            <span className="header-patient-id">#{selectedPatient.id}</span>
          </div>
        )}

        <button className="header-settings-btn" onClick={onSettingsClick}>
          <Settings size={14} />
          <span>Settings</span>
        </button>
      </div>
    </header>
  )
}
