import { useState } from 'react'
import { Plus, Search, Trash2, Circle } from 'lucide-react'
import { usePatients } from '../context/usePatients'
import './PatientSidebar.css'

const STATUS_FILTERS = ['All', 'Living', 'Deceased', 'Recurrence']

const STATUS_COLORS = {
  Living: '#16a34a',
  Deceased: '#6b7280',
  Recurrence: '#f59e0b',
}

export default function PatientSidebar() {
  const { patients, selectedId, setSelectedId, addPatient, removePatient } = usePatients()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [adding, setAdding] = useState(false)

  const handleAdd = async () => {
    setAdding(true)
    try {
      await addPatient()
    } finally {
      setAdding(false)
    }
  }

  const handleDelete = async (e, id) => {
    e.stopPropagation()
    if (confirm('Remove this patient profile?')) {
      await removePatient(id)
    }
  }

  const filtered = patients.filter(p => {
    const matchFilter = filter === 'All' || p.status === filter
    const q = search.toLowerCase()
    const matchSearch = !q ||
      p.id.toLowerCase().includes(q) ||
      (p.name || '').toLowerCase().includes(q)
    return matchFilter && matchSearch
  })

  return (
    <aside className="sidebar">
      <button
        className="sidebar-add-btn"
        onClick={handleAdd}
        disabled={adding}
      >
        <Plus size={15} />
        {adding ? 'Adding…' : 'Add Patient Profile'}
      </button>

      <div className="sidebar-search">
        <Search size={13} className="sidebar-search-icon" />
        <input
          type="text"
          placeholder="Search ID, name, stage…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="sidebar-search-input"
        />
      </div>

      <div className="sidebar-filters">
        {STATUS_FILTERS.map(f => (
          <button
            key={f}
            className={`sidebar-filter-pill${filter === f ? ' active' : ''}`}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="sidebar-list">
        {filtered.length === 0 && (
          <div className="sidebar-empty">No patients found</div>
        )}
        {filtered.map(p => (
          <div
            key={p.id}
            className={`sidebar-item${selectedId === p.id ? ' selected' : ''}`}
            onClick={() => setSelectedId(p.id)}
          >
            <div className="sidebar-item-main">
              <div className="sidebar-item-header">
                <span className="sidebar-item-id">
                  <Circle
                    size={7}
                    fill={STATUS_COLORS[p.status] || '#9ca3af'}
                    color={STATUS_COLORS[p.status] || '#9ca3af'}
                  />
                  {p.name ? p.name : `#${p.id}`}
                </span>
                <button
                  className="sidebar-delete-btn"
                  onClick={(e) => handleDelete(e, p.id)}
                  title="Remove patient"
                >
                  <Trash2 size={12} />
                </button>
              </div>
              <div className="sidebar-item-meta">
                {p.name && <span className="sidebar-item-subid">#{p.id}</span>}
                {Object.keys(p.analyses || {}).length > 0 && (
                  <span className="sidebar-item-badge">
                    {Object.keys(p.analyses).length} analysis
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        {patients.length} patient profile{patients.length !== 1 ? 's' : ''}
      </div>
    </aside>
  )
}
