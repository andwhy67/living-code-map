const STOPS = ['#3b82f6', '#06b6d4', '#22d3ee', '#4ade80', '#a3e635', '#fbbf24', '#f97316', '#ef4444']

export default function LayerLegend() {
  const gradient = `linear-gradient(to right, ${STOPS.join(', ')})`

  return (
    <div style={{
      position: 'fixed', right: 20, bottom: 48,
      background: 'rgba(8,8,16,0.88)', backdropFilter: 'blur(12px)',
      border: '1px solid #1e293b', borderRadius: 10,
      padding: '10px 14px', zIndex: 150, minWidth: 180,
    }}>
      <div style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
        Dependency Depth
      </div>
      <div style={{ height: 8, borderRadius: 4, background: gradient, marginBottom: 6 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: '#334155' }}>
        <span>foundation</span>
        <span>application</span>
      </div>
    </div>
  )
}
