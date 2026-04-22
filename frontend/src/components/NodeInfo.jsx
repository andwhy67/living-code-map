import { NODE_COLORS } from './GraphNode'

export default function NodeInfo({ node, onClose, focusMode, onFocusMode, graph, layerMap, onSimulate, simulating }) {
  const color = NODE_COLORS[node.type] ?? '#64748b'

  // Count direct deps/dependents for this node (imports + calls)
  const depsCount   = graph?.edges.filter(e => (e.type === 'imports' || e.type === 'calls') && e.source === node.id).length ?? 0
  const impactCount = graph?.edges.filter(e => (e.type === 'imports' || e.type === 'calls') && e.target === node.id).length ?? 0
  const callsOut    = graph?.edges.filter(e => e.type === 'calls' && e.source === node.id).length ?? 0
  const callsIn     = graph?.edges.filter(e => e.type === 'calls' && e.target === node.id).length ?? 0
  const layerVal    = layerMap?.[node.id]

  function toggleMode(mode) {
    onFocusMode(focusMode === mode ? null : mode)
  }

  return (
    <div style={{
      position: 'fixed', right: 20, top: 20, width: 290,
      background: 'rgba(8, 8, 16, 0.92)', backdropFilter: 'blur(14px)',
      border: `1px solid ${color}55`, borderRadius: 12,
      padding: 20, color: '#e2e8f0', zIndex: 100,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <span style={{
          background: color + '22', color, padding: '3px 10px',
          borderRadius: 20, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em',
        }}>
          {node.type}
        </span>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: '#475569', cursor: 'pointer', fontSize: 20, lineHeight: 1, padding: 0 }}
        >
          ×
        </button>
      </div>

      <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 12, wordBreak: 'break-word' }}>
        {node.label}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        {node.path && <Row label="path" value={node.path} mono />}
        {node.language && <Row label="language" value={node.language} />}
        {node.line_count != null && <Row label="lines" value={node.line_count} />}
        {node.start_line != null && <Row label="location" value={`${node.start_line} – ${node.end_line}`} />}
        {node.parent_name && <Row label="parent" value={node.parent_name} />}
        {callsOut > 0 && <Row label="calls →" value={callsOut} color="#2dd4bf" />}
        {callsIn  > 0 && <Row label="← called by" value={callsIn} color="#2dd4bf" />}
        {layerVal != null && (
          <Row label="depth" value={`${Math.round(layerVal * 100)}%`} color="#3b82f6" />
        )}
      </div>

      {/* Execution simulation — function/method nodes with outgoing calls */}
      {(node.type === 'function' || node.type === 'method') && callsOut > 0 && (
        <div style={{ borderTop: '1px solid #1e293b', paddingTop: 12, marginTop: 2 }}>
          <button
            onClick={() => onSimulate?.(node.id)}
            disabled={simulating}
            style={modeBtn('#2dd4bf', simulating)}
          >
            {simulating ? '◉ running…' : `▶ Simulate execution (${callsOut} calls)`}
          </button>
        </div>
      )}

      {/* Analysis mode buttons — only for file/class nodes */}
      {(node.type === 'file' || node.type === 'class' || node.type === 'folder') && (
        <div style={{ borderTop: '1px solid #1e293b', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2 }}>
            Analysis
          </div>
          <button
            onClick={() => toggleMode('deps')}
            style={modeBtn('#f97316', focusMode === 'deps')}
          >
            → Dependencies ({depsCount} imports)
          </button>
          <button
            onClick={() => toggleMode('impact')}
            style={modeBtn('#06b6d4', focusMode === 'impact')}
          >
            ← Impact ({impactCount} dependents)
          </button>
        </div>
      )}
    </div>
  )
}

function Row({ label, value, mono, color }) {
  return (
    <div style={{ display: 'flex', gap: 8, fontSize: 12 }}>
      <span style={{ color: '#475569', minWidth: 72, flexShrink: 0 }}>{label}</span>
      <span style={{ color: color ?? '#94a3b8', fontFamily: mono ? 'monospace' : 'inherit', wordBreak: 'break-all' }}>
        {value}
      </span>
    </div>
  )
}

function modeBtn(color, active) {
  return {
    width: '100%', padding: '6px 10px', borderRadius: 6,
    border: `1px solid ${active ? color : color + '44'}`,
    background: active ? color + '22' : 'transparent',
    color: active ? color : color + 'aa',
    fontSize: 11, fontWeight: 600, cursor: 'pointer',
    textAlign: 'left', letterSpacing: '0.02em',
    transition: 'all 0.15s',
  }
}
