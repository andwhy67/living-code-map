const STYLES = [
  { id: 'lines',  label: 'Lines',  desc: 'минимализм' },
  { id: 'flow',   label: 'Flow',   desc: 'кривые'     },
  { id: 'cosmos', label: 'Cosmos', desc: '3D трубки'  },
]

export default function EdgeStyleSelector({ value, onChange }) {
  return (
    <div style={{
      position: 'fixed', bottom: 20, right: 20, zIndex: 100,
      display: 'flex', flexDirection: 'column', gap: 4,
      alignItems: 'flex-end',
    }}>
      <div style={{ fontSize: 9, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 2 }}>
        Edge style
      </div>
      {STYLES.map(s => (
        <button
          key={s.id}
          onClick={() => onChange(s.id)}
          style={{
            padding: '5px 14px', borderRadius: 8, border: 'none',
            cursor: 'pointer', fontSize: 12, fontWeight: 600,
            letterSpacing: '0.05em', transition: 'all 0.15s',
            background: value === s.id ? 'rgba(249,115,22,0.2)' : 'rgba(8,8,16,0.8)',
            color:      value === s.id ? '#f97316' : '#475569',
            outline:    value === s.id ? '1px solid #f9731655' : '1px solid #1e293b',
          }}
        >
          {s.label}
          <span style={{ fontSize: 10, marginLeft: 6, opacity: 0.6, fontWeight: 400 }}>
            {s.desc}
          </span>
        </button>
      ))}
    </div>
  )
}
