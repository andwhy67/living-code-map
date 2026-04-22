export default function Timeline({ timeline, index, onIndex, currentCommit, onClose }) {
  if (!timeline) return null

  const total = timeline.commits.length

  const addedCount   = Object.values(currentCommit?.changes ?? {}).filter(s => s === 'added').length
  const deletedCount = Object.values(currentCommit?.changes ?? {}).filter(s => s === 'deleted').length
  const modCount     = Object.values(currentCommit?.changes ?? {}).filter(s => s === 'modified').length

  return (
    <div style={{
      position: 'fixed', bottom: 0, left: 268, right: 0,
      background: 'rgba(8,8,16,0.94)', backdropFilter: 'blur(12px)',
      borderTop: '1px solid #1e293b', padding: '10px 20px 12px',
      zIndex: 200, userSelect: 'none',
    }}>
      {/* Top row: commit info */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 8 }}>
        <button
          onClick={onClose}
          style={{ background: 'none', border: '1px solid #1e293b', color: '#64748b', borderRadius: 5, padding: '2px 8px', fontSize: 11, cursor: 'pointer' }}
        >
          ✕ close
        </button>

        {currentCommit && (
          <>
            <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#06b6d4' }}>
              {currentCommit.hash}
            </span>
            <span style={{ fontSize: 12, color: '#94a3b8' }}>
              {currentCommit.date}
            </span>
            <span style={{ fontSize: 12, color: '#e2e8f0', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {currentCommit.message}
            </span>
            <span style={{ fontSize: 11, color: '#64748b' }}>
              {currentCommit.author}
            </span>
            <span style={{ fontSize: 11, color: '#22c55e' }}>+{addedCount}</span>
            <span style={{ fontSize: 11, color: '#f97316' }}>~{modCount}</span>
            <span style={{ fontSize: 11, color: '#ef4444' }}>-{deletedCount}</span>
            <span style={{ fontSize: 11, color: '#334155' }}>
              {index + 1} / {total}
            </span>
          </>
        )}
      </div>

      {/* Slider */}
      <div style={{ position: 'relative' }}>
        <input
          type="range"
          min={0}
          max={total - 1}
          value={index}
          onChange={e => onIndex(Number(e.target.value))}
          style={{ width: '100%', accentColor: '#06b6d4', cursor: 'pointer' }}
        />
        {/* Tick markers every 10% */}
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
          {[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(f => {
            const i = Math.round(f * (total - 1))
            return (
              <span key={f} style={{ fontSize: 9, color: '#334155' }}>
                {timeline.commits[i]?.date?.slice(0, 7) ?? ''}
              </span>
            )
          })}
        </div>
      </div>
    </div>
  )
}
