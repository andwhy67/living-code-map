import { COMMUNITY_COLORS } from './GraphNode'

export default function CommunityLegend({ communityMap, nodes }) {
  if (!communityMap || !nodes) return null

  // Count nodes per community, only show communities with >1 node
  const counts = {}
  for (const id of Object.values(communityMap)) {
    counts[id] = (counts[id] ?? 0) + 1
  }

  // Sort by size desc, take top 10
  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)

  if (sorted.length === 0) return null

  return (
    <div style={{
      position: 'fixed', right: 20, bottom: 48,
      background: 'rgba(8,8,16,0.88)', backdropFilter: 'blur(12px)',
      border: '1px solid #1e293b', borderRadius: 10,
      padding: '10px 14px', zIndex: 150, minWidth: 140,
    }}>
      <div style={{ fontSize: 10, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
        Modules
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {sorted.map(([id, count]) => {
          const color = COMMUNITY_COLORS[Number(id) % COMMUNITY_COLORS.length]
          return (
            <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{
                width: 9, height: 9, borderRadius: '50%', flexShrink: 0,
                background: color, boxShadow: `0 0 6px ${color}`,
              }} />
              <span style={{ fontSize: 11, color: '#94a3b8' }}>
                cluster {Number(id) + 1}
              </span>
              <span style={{ fontSize: 10, color: '#334155', marginLeft: 'auto', paddingLeft: 8 }}>
                {count}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
