import { createContext, useState, useEffect, useCallback } from 'react'
import { createPatient, updatePatient, deletePatient } from '../utils/api'

const PatientContext = createContext(null)

export function PatientProvider({ children }) {
  const [patients, setPatients] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('nb_patients') || '[]')
    } catch {
      return []
    }
  })
  const [selectedId, setSelectedId] = useState(() => {
    return localStorage.getItem('nb_selected') || null
  })
  const [backendOnline, setBackendOnline] = useState(false)

  const selectedPatient = patients.find(p => p.id === selectedId) || null

  // Persist to localStorage
  useEffect(() => {
    localStorage.setItem('nb_patients', JSON.stringify(patients))
  }, [patients])

  useEffect(() => {
    if (selectedId) localStorage.setItem('nb_selected', selectedId)
    else localStorage.removeItem('nb_selected')
  }, [selectedId])

  const addPatient = useCallback(async () => {
    try {
      const newP = await createPatient({
        name: '',
        dob: '',
        sex: '',
        biomarkers: [],
        previous_cancers: [],
        status: 'Living',
      })
      const enriched = { ...newP, analyses: {}, mriImages: {} }
      setPatients(prev => [...prev, enriched])
      setSelectedId(newP.id)
      return enriched
    } catch {
      // Backend offline — create locally
      const id = Math.random().toString(36).slice(2, 10).toUpperCase()
      const newP = {
        id,
        name: '',
        dob: '',
        sex: '',
        biomarkers: [],
        previous_cancers: [],
        status: 'Living',
        analyses: {},
        mriImages: {},
      }
      setPatients(prev => [...prev, newP])
      setSelectedId(id)
      return newP
    }
  }, [])

  const savePatient = useCallback(async (id, data) => {
    try {
      await updatePatient(id, data)
    } catch {
      // offline — update locally only
    }
    setPatients(prev =>
      prev.map(p => (p.id === id ? { ...p, ...data } : p))
    )
  }, [])

  const removePatient = useCallback(async (id) => {
    try {
      await deletePatient(id)
    } catch {
      // offline
    }
    setPatients(prev => prev.filter(p => p.id !== id))
    if (selectedId === id) setSelectedId(null)
  }, [selectedId])

  const setAnalysisResult = useCallback((patientId, analysisType, result, imageDataUrl) => {
    setPatients(prev =>
      prev.map(p => {
        if (p.id !== patientId) return p
        return {
          ...p,
          analyses: { ...p.analyses, [analysisType]: result },
          mriImages: { ...p.mriImages, [analysisType]: imageDataUrl },
        }
      })
    )
  }, [])

  const setReport = useCallback((patientId, analysisType, report) => {
    setPatients(prev =>
      prev.map(p => {
        if (p.id !== patientId) return p
        return {
          ...p,
          reports: { ...(p.reports || {}), [analysisType]: report },
        }
      })
    )
  }, [])

  return (
    <PatientContext.Provider value={{
      patients,
      selectedPatient,
      selectedId,
      setSelectedId,
      addPatient,
      savePatient,
      removePatient,
      setAnalysisResult,
      setReport,
      backendOnline,
      setBackendOnline,
    }}>
      {children}
    </PatientContext.Provider>
  )
}

export { PatientContext }
