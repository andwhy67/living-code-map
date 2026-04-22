import { useState, useEffect, useRef } from 'react'
import { NODE_COLORS } from './GraphNode'

export default function Search({ graph, onSelect, onClose }) {
  const [query, setQuery]     = useState('')
  const [cursor, setCursor]   = useState(0)
  const inputRef              = useRef()
  const listRef               = useRef()

  useEffect(() => { inputRef.current?.focus() }, [])

  // Filter nodes by label or path
  const results = query.trim().length < 1 ? [] : (() => {
    const q = query.toLowerCase()
    return graph.nodes
      .filter(n => n.label?.toLowerCase().includes(q) || n.path?.toLowerCase().includes(q))
      .slice(0, 12)
  })()

  useEffect(() => { setCursor(0) }, [query])

  function handleKey(e) {
    if (e.key === 'Escape') { onClose(); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, results.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)) }
    if (e.key === 'Enter' && results[cursor]) { pick(results[cursor]) }
  }

  function pick(node) {
    onSelect(node)
    onClose()
  }

  // Scroll active item into view
  useEffect(() => {
    const el = listRef.current?.children[cursor]
    el?.scrollIntoView({ block: 'nearest' })
  }, [cursor])

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 300,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        paddingTop: 80, background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          width: 480, background: 'rgba(8,8,16,0.97)', border: '1px solid #1e293b',
          borderRadius: 14, overflow: 'hidden', boxShadow: '0 24px 80px rgba(0,0,0,0.8)',
        }}
      >
        {/* Input */}
        <div style={{ display: 'flex', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid #1e293b' }}>
          <span style={{ color: '#334155', marginRight: 10, fontSize: 15 }}>⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Search nodes…"
            style={{
              flex: 1, background: 'none', border: 'none', outline: 'none',
              color: '#e2e8f0', fontSize: 14, caretColor: '#06b6d4',
            }}
          />
          <span style={{ fontSize: 10, color: '#334155', marginLeft: 8 }}>ESC</span>
        </div>

        {/* Results */}
        {results.length > 0 && (
          <div ref={listRef} style={{ maxHeight: 360, overflowY: 'auto' }}>
            {results.map((node, i) => {
              const color  = NODE_COLORS[node.type] ?? '#64748b'
              const active = i === cursor
              return (
                <div
                  key={node.id}
                  onClick={() => pick(node)}
                  onMouseEnter={() => setCursor(i)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '9px 18px', cursor: 'pointer',
                    background: active ? '#ffffff08' : 'transparent',
                    borderLeft: `2px solid ${active ? color : 'transparent'}`,
                  }}
                >
                  <span style={{
                    fontSize: 10, fontWeight: 700, color, textTransform: 'uppercase',
                    minWidth: 54, letterSpacing: '0.06em',
                  }}>
                    {node.type}
                  </span>
                  <span style={{ fontSize: 13, color: '#e2e8f0', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {node.label}
                  </span>
                  {node.path && (
                    <span style={{ fontSize: 10, color: '#334155', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 160 }}>
                      {node.path}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {query.trim() && results.length === 0 && (
          <div style={{ padding: '16px 18px', fontSize: 13, color: '#334155' }}>
            No nodes found
          </div>
        )}

        {!query.trim() && (
          <div style={{ padding: '10px 18px 14px', fontSize: 11, color: '#1e3a5f', lineHeight: 1.9 }}>
            <div>↑↓ navigate · Enter select · Esc close</div>
          </div>
        )}
      </div>
    </div>
  )
}
