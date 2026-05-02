import { useState, useRef, useEffect, useCallback } from 'react'
import { Send, Bot, User, Trash2, AlertTriangle, Sparkles } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import { usePatients } from '../context/usePatients'
import { streamChat, clearChat } from '../utils/api'
import './AIAssistant.css'

const SUGGESTED_QUESTIONS = [
  "What does this diagnosis mean for the patient?",
  "How confident should I be in this result?",
  "What follow-up tests would you recommend?",
  "Can you explain the Grad-CAM heatmap?",
  "What are the treatment options for this finding?",
  "How does MC Dropout uncertainty affect interpretation?",
]

function MessageBubble({ message }) {
  const isUser = message.role === 'user'
  return (
    <div className={`message-wrap ${isUser ? 'user' : 'assistant'}`}>
      <div className={`message-avatar ${isUser ? 'user' : 'assistant'}`}>
        {isUser ? <User size={14} /> : <Bot size={14} />}
      </div>
      <div className={`message-bubble ${isUser ? 'user' : 'assistant'}`}>
        {isUser ? (
          <p>{message.content}</p>
        ) : (
          <ReactMarkdown>{message.content}</ReactMarkdown>
        )}
        {message.streaming && (
          <span className="streaming-cursor" />
        )}
      </div>
    </div>
  )
}

export default function AIAssistant() {
  const { selectedPatient } = usePatients()
  const patientId = selectedPatient?.id
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const bottomRef = useRef()
  const inputRef = useRef()

  const resetChat = useCallback(() => {
    setMessages([])
    setError(null)
  }, [])

  // Reset chat when patient changes — intentional setState in effect
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { resetChat() }, [patientId, resetChat])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async (text) => {
    const msg = text || input.trim()
    if (!msg || loading) return

    setInput('')
    setError(null)
    setMessages(prev => [...prev, { role: 'user', content: msg }])
    setLoading(true)

    // Add placeholder assistant message
    setMessages(prev => [...prev, { role: 'assistant', content: '', streaming: true }])

    const analyses = selectedPatient?.analyses || {}
    const latestType = Object.keys(analyses).find(k => analyses[k]) || null
    const analysisContext = latestType ? analyses[latestType] : null

    const patientContext = selectedPatient ? {
      name: selectedPatient.name,
      dob: selectedPatient.dob,
      sex: selectedPatient.sex,
      previous_cancers: selectedPatient.previous_cancers || [],
    } : null

    try {
      const stream = streamChat({
        patient_id: selectedPatient?.id,
        message: msg,
        patient_context: patientContext,
        analysis_context: analysisContext,
      })

      let accum = ''
      for await (const chunk of stream) {
        if (chunk.error) {
          throw new Error(chunk.error)
        }
        if (chunk.done) break
        accum += chunk.content || ''
        setMessages(prev => {
          const updated = [...prev]
          updated[updated.length - 1] = {
            role: 'assistant',
            content: accum,
            streaming: true,
          }
          return updated
        })
      }

      // Finalize
      setMessages(prev => {
        const updated = [...prev]
        updated[updated.length - 1] = { role: 'assistant', content: accum, streaming: false }
        return updated
      })
    } catch (err) {
      setError(err.message)
      // Remove streaming placeholder
      setMessages(prev => prev.filter(m => !m.streaming))
    } finally {
      setLoading(false)
      inputRef.current?.focus()
    }
  }

  const handleClear = async () => {
    if (selectedPatient?.id) {
      await clearChat(selectedPatient.id).catch(() => {})
    }
    setMessages([])
    setError(null)
  }

  const hasAnalysis = selectedPatient && Object.keys(selectedPatient.analyses || {}).some(k => selectedPatient.analyses[k])

  return (
    <div className="ai-root">
      {/* Header */}
      <div className="ai-header">
        <div className="ai-header-left">
          <div className="ai-avatar">
            <Sparkles size={16} />
          </div>
          <div>
            <div className="ai-title">NeuroBridge AI Assistant</div>
            <div className="ai-subtitle">Powered by DeepSeek · Patient-aware clinical Q&A</div>
          </div>
        </div>
        {messages.length > 0 && (
          <button className="btn btn-secondary btn-sm" onClick={handleClear}>
            <Trash2 size={12} /> Clear chat
          </button>
        )}
      </div>

      {/* Context banner */}
      {hasAnalysis && (
        <div className="ai-context-banner">
          <Bot size={12} />
          AI has access to patient info and analysis results for context-aware responses.
        </div>
      )}

      {/* Messages */}
      <div className="ai-messages">
        {messages.length === 0 && (
          <div className="ai-welcome">
            <div className="ai-welcome-icon">
              <Bot size={28} />
            </div>
            <h3>Ask me anything about this patient's analysis</h3>
            <p>I can explain findings, discuss confidence levels, suggest follow-up tests, and more.</p>

            <div className="suggested-questions">
              {SUGGESTED_QUESTIONS.map((q, i) => (
                <button
                  key={i}
                  className="suggested-q"
                  onClick={() => handleSend(q)}
                  disabled={loading}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <MessageBubble key={i} message={m} />
        ))}

        {error && (
          <div className="alert alert-error ai-error">
            <AlertTriangle size={13} />
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="ai-input-area">
        <div className="ai-input-wrap">
          <textarea
            ref={inputRef}
            className="ai-input"
            placeholder="Ask about the analysis, findings, recommendations…"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                handleSend()
              }
            }}
            rows={1}
            disabled={loading}
          />
          <button
            className="ai-send-btn"
            onClick={() => handleSend()}
            disabled={!input.trim() || loading}
          >
            {loading ? <span className="spinner" /> : <Send size={15} />}
          </button>
        </div>
        <div className="ai-input-hint">Press Enter to send · Shift+Enter for new line · For research purposes only</div>
      </div>
    </div>
  )
}
