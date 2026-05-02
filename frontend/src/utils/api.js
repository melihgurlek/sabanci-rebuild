const BASE = '/api'

// ---- Patients ----

export async function listPatients() {
  const r = await fetch(`${BASE}/patients`)
  if (!r.ok) throw new Error('Failed to fetch patients')
  return r.json()
}

export async function createPatient(data) {
  const r = await fetch(`${BASE}/patients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!r.ok) throw new Error('Failed to create patient')
  return r.json()
}

export async function updatePatient(id, data) {
  const r = await fetch(`${BASE}/patients/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!r.ok) throw new Error('Failed to update patient')
  return r.json()
}

export async function deletePatient(id) {
  const r = await fetch(`${BASE}/patients/${id}`, { method: 'DELETE' })
  if (!r.ok) throw new Error('Failed to delete patient')
  return r.json()
}

// ---- Analysis ----

export async function analyzeImage(file, analysisType, patientId, includeGradCam = false) {
  const form = new FormData()
  form.append('file', file)
  form.append('analysis_type', analysisType)
  if (patientId) form.append('patient_id', patientId)
  form.append('include_gradcam', includeGradCam ? 'true' : 'false')

  const r = await fetch(`${BASE}/analyze`, { method: 'POST', body: form })
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: 'Analysis failed' }))
    throw new Error(err.detail || 'Analysis failed')
  }
  return r.json()
}

// ---- Report ----

export async function generateReport(payload) {
  const r = await fetch(`${BASE}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: 'Report generation failed' }))
    throw new Error(err.detail || 'Report generation failed')
  }
  return r.json()
}

// ---- Chat (streaming) ----

export async function* streamChat(payload) {
  const r = await fetch(`${BASE}/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: 'Chat failed' }))
    throw new Error(err.detail || 'Chat request failed')
  }

  const reader = r.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop()
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        try {
          const data = JSON.parse(line.slice(6))
          yield data
        } catch {
          // ignore malformed
        }
      }
    }
  }
}

export async function clearChat(patientId) {
  await fetch(`${BASE}/chat/${patientId}`, { method: 'DELETE' })
}

// ---- Settings ----

export async function getSettings() {
  const r = await fetch(`${BASE}/settings`)
  if (!r.ok) throw new Error('Failed to get settings')
  return r.json()
}

export async function updateSettings(data) {
  const r = await fetch(`${BASE}/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!r.ok) throw new Error('Failed to update settings')
  return r.json()
}

export async function checkHealth() {
  const r = await fetch(`${BASE}/health`)
  if (!r.ok) throw new Error('Backend unreachable')
  return r.json()
}
