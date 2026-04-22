import { useState } from 'react'

const STATUS_COLOR = {
  done:    '#22c55e',
  cloning: '#eab308',
  pending: '#64748b',
  error:   '#ef4444',
}

const ACTIVE = new Set(['pending', 'cloning'])

export default function Sidebar({ repos, selectedRepoId, onSelect, onAdd, onParse, onBuildGraph, onVisualize, onAnalytics }) {
  const [url, setUrl]       = useState('')
  const [busy, setBusy]     = useState(null)
  const [addErr, setAddErr] = useState('')
  const [actErr, setActErr] = useState('')

  async function handleAdd(e) {
    e.preventDefault()
    if (!url.trim()) return
    setAddErr('')
    try {
      await onAdd(url.trim())
      setUrl('')
    } catch (err) {
      setAddErr(err.message)
    }
  }

  async function act(fn, id) {
    setBusy(id)
    setActErr('')
    try { await fn(id) } catch (e) { setActErr(e.message) } finally { setBusy(null) }
  }

  return (
    <div style={{
      position: 'fixed', left: 0, top: 0, bottom: 0, width: 268,
      background: 'rgba(8,8,16,0.92)', backdropFilter: 'blur(14px)',
      borderRight: '1px solid #1e293b', padding: '18px 14px',
      color: '#e2e8f0', zIndex: 100, overflowY: 'auto',
      display: 'flex', flexDirection: 'column', gap: 0,
    }}>
      {/* Header */}
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: '#06b6d4', letterSpacing: '0.1em', textTransform: 'uppercase' }}>
          Living Code Map
        </div>
        <div style={{ fontSize: 10, color: '#334155', marginTop: 2 }}>3D code universe</div>
      </div>

      {/* Add repo form */}
      <form onSubmit={handleAdd} style={{ marginBottom: 18 }}>
        <input
          value={url}
          onChange={e => setUrl(e.target.value)}
          placeholder="https://github.com/org/repo"
          style={{
            width: '100%', padding: '8px 10px', borderRadius: 7,
            background: '#0d1117', border: '1px solid #1e293b',
            color: '#e2e8f0', fontSize: 12, outline: 'none',
            boxSizing: 'border-box', marginBottom: 6,
          }}
        />
        <button type="submit" style={btnStyle('#06b6d4')}>
          + Add Repository
        </button>
        {addErr && <div style={{ fontSize: 11, color: '#ef4444', marginTop: 5 }}>{addErr}</div>}
        {actErr && <div style={{ fontSize: 11, color: '#ef4444', marginTop: 5 }}>{actErr}</div>}
      </form>

      {/* Repos list */}
      <div style={{ fontSize: 10, color: '#475569', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
        Repositories
      </div>

      {repos.length === 0 && (
        <div style={{ fontSize: 12, color: '#334155', padding: '8px 0' }}>No repos yet</div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {repos.map(repo => {
          const isActive  = ACTIVE.has(repo.status)
          const canParse  = repo.status === 'done' && !repo.parsed_at && !repo.parse_error
          const canBuild  = !!repo.parsed_at
          const canViz    = !!repo.parsed_at
          const isBusy    = busy === repo.id

          return (
            <div
              key={repo.id}
              style={{
                borderRadius: 9, background: selectedRepoId === repo.id ? '#0f2a4a' : '#0d1117',
                border: `1px solid ${selectedRepoId === repo.id ? '#06b6d4' : '#1e293b'}`,
                padding: '10px 12px',
              }}
            >
              {/* Name + status */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 8 }}>
                <span style={{
                  width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
                  background: STATUS_COLOR[repo.status] ?? '#64748b',
                  boxShadow: isActive ? `0 0 5px ${STATUS_COLOR[repo.status]}` : 'none',
                  animation: isActive ? 'pulse 1.4s infinite' : 'none',
                }} />
                <span style={{ fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {repo.name}
                </span>
              </div>

              {/* Status line */}
              <div style={{ fontSize: 11, color: '#475569', marginBottom: repo.error_message ? 4 : 8 }}>
                {isActive ? `${repo.status}…` : repo.status}
                {repo.parsed_at && <span style={{ color: '#22c55e', marginLeft: 8 }}>parsed ✓</span>}
                {repo.parse_error && <span style={{ color: '#ef4444', marginLeft: 8 }}>parse error</span>}
              </div>
              {repo.error_message && (
                <div style={{ fontSize: 10, color: '#ef4444', marginBottom: 8, wordBreak: 'break-word' }}>
                  {repo.error_message}
                </div>
              )}

              {/* Action buttons */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {canParse && (
                  <button
                    disabled={isBusy}
                    onClick={() => act(onParse, repo.id)}
                    style={btnStyle('#3b82f6', isBusy)}
                  >
                    {isBusy ? 'starting…' : 'Parse Code'}
                  </button>
                )}
                {canBuild && (
                  <button
                    disabled={isBusy}
                    onClick={() => act(onBuildGraph, repo.id)}
                    style={btnStyle('#a855f7', isBusy)}
                  >
                    {isBusy ? 'starting…' : 'Build Graph'}
                  </button>
                )}
                {canViz && (
                  <button
                    onClick={() => onVisualize(repo.id)}
                    style={btnStyle(selectedRepoId === repo.id ? '#06b6d4' : '#1e293b')}
                  >
                    {selectedRepoId === repo.id ? 'Viewing ✓' : 'Visualize 3D'}
                  </button>
                )}
                {canBuild && (
                  <button
                    disabled={isBusy}
                    onClick={() => act(onAnalytics, repo.id)}
                    style={btnStyle('#ef4444', isBusy)}
                  >
                    {isBusy ? 'analyzing…' : 'Analyze'}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Legend */}
      <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid #0f172a' }}>
        <div style={{ fontSize: 10, color: '#1e3a5f', lineHeight: 1.8 }}>
          <div style={{ color: '#f97316' }}>━━ imports</div>
          <div style={{ color: '#2dd4bf' }}>━━ calls</div>
          <div style={{ color: '#1e3a5f88' }}>━━ contains</div>
        </div>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1 }
          50% { opacity: 0.4 }
        }
      `}</style>
    </div>
  )
}

function btnStyle(color, disabled) {
  return {
    width: '100%', padding: '6px 0', borderRadius: 6, border: `1px solid ${color}`,
    background: color + '18', color, fontSize: 11, fontWeight: 600,
    cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1,
    letterSpacing: '0.04em',
  }
}
