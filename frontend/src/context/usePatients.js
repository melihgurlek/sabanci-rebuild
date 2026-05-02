import { useContext } from 'react'
import { PatientContext } from './PatientContext'

export const usePatients = () => useContext(PatientContext)
