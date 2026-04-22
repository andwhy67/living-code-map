import { useState, useEffect } from 'react'
import { useGraph } from './hooks/useGraph'
import { useTimeline } from './hooks/useTimeline'
import Universe from './components/Universe'
import Sidebar from './components/Sidebar'
import NodeInfo from './components/NodeInfo'
import EdgeStyleSelector from './components/EdgeStyleSelector'
import Timeline from './components/Timeline'
import Search from './components/Search'
import CommunityLegend from './components/CommunityLegend'
import LayerLegend from './components/LayerLegend'

export default function App() {
  const [repoId, setRepoId] = useState(null)
  const [selectedNode, setSelectedNode] = useState(null)
  const [edgeStyle, setEdgeStyle] = useState('lines')

  const { repos, graph, loading, error, addRepo, parseRepo, buildGraph, loadGraph, computeAnalytics } = useGraph(repoId)
  const { timeline, index, setIndex, aliveIds, currentCommit, load: loadTimeline, loading: timelineLoading } = useTimeline(repoId)
  const [showTimeline, setShowTimeline] = useState(false)
  const [showSearch, setShowSearch]   = useState(false)
  const [focusMode, setFocusMode]         = useState(null)  // null | 'deps' | 'impact'
  const [showCommunities, setShowCommunities] = useState(false)
  const [showLayers, setShowLayers]           = useState(false)
  const [executionPulses, setExecutionPulses] = useState(null)  // {nodeId: timestampMs}

  function simulateExecution(startNodeId) {
    if (!graph) return
    // Build adjacency from calls edges
    const adj = {}
    for (const e of graph.edges) {
      if (e.type !== 'calls') continue
      if (!adj[e.source]) adj[e.source] = []
      adj[e.source].push(e.target)
    }
    // BFS to compute delays per node
    const pulses = {}
    const STEP_MS = 380
    const queue = [[startNodeId, 0]]
    const visited = new Set()
    while (queue.length > 0) {
      const [nodeId, depth] = queue.shift()
      if (visited.has(nodeId)) continue
      visited.add(nodeId)
      pulses[nodeId] = Date.now() + depth * STEP_MS
      for (const next of (adj[nodeId] ?? [])) {
        if (!visited.has(next)) queue.push([next, depth + 1])
      }
    }
    setExecutionPulses(pulses)
    // Auto-clear after animation finishes
    const maxDelay = Math.max(...Object.values(pulses).map(t => t - Date.now()))
    setTimeout(() => setExecutionPulses(null), maxDelay + 2000)
  }

  // Community map: node_id → community_index (from analytics)
  const communityMap = graph?.analytics?.communities ?? null
  // Layer map: node_id → 0..1 depth (from analytics)
  const layerMap     = graph?.analytics?.layers ?? null

  // Ctrl+K → open search
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        if (graph) setShowSearch(s => !s)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [graph])

  // Compute focused node IDs for dependency/impact modes
  const focusIds = (() => {
    if (!selectedNode || !focusMode || !graph) return null
    const id = selectedNode.id
    const ids = new Set([id])
    for (const e of graph.edges) {
      const relevant = e.type === 'imports' || e.type === 'calls'
      if (!relevant) continue
      if (focusMode === 'deps'   && e.source === id) ids.add(e.target)
      if (focusMode === 'impact' && e.target === id) ids.add(e.source)
    }
    return ids
  })()

  function handleVisualize(id) {
    setSelectedNode(null)
    setFocusMode(null)
    setRepoId(id)
    loadGraph(id)
    setShowTimeline(false)
  }

  function handleToggleTimeline() {
    if (!showTimeline) {
      loadTimeline(repoId)
      setShowTimeline(true)
    } else {
      setShowTimeline(false)
    }
  }

  async function handleBuildGraph(id) {
    await buildGraph(id)
    // Граф строится в фоне — поллим Neo4j пока не появятся ноды
    setRepoId(id)
    const poll = async (attempt = 0) => {
      if (attempt > 15) return          // 15 × 1.5s = 22.5s максимум
      const data = await fetch(`/api/v1/repos/${id}/graph`).then(r => r.json())
      if (data.nodes?.length > 0) {
        loadGraph(id)
      } else {
        setTimeout(() => poll(attempt + 1), 1500)
      }
    }
    poll()
  }

  return (
    <div style={{ width: '100vw', height: '100vh', overflow: 'hidden' }}>
      <Sidebar
        repos={repos}
        selectedRepoId={repoId}
        onAdd={addRepo}
        onParse={parseRepo}
        onBuildGraph={handleBuildGraph}
        onAnalytics={computeAnalytics}
        onVisualize={handleVisualize}
        onSelect={handleVisualize}
      />

      {loading && (
        <div style={{
          position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
          color: '#06b6d4', fontSize: 13, letterSpacing: '0.1em',
        }}>
          building universe…
        </div>
      )}

      {error && !loading && (
        <div style={{
          position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
          color: '#ef4444', fontSize: 13, textAlign: 'center', maxWidth: 340, lineHeight: 1.6,
        }}>
          {error}
        </div>
      )}

      {graph && !loading && (
        <Universe
          graph={graph}
          onNodeClick={node => { setSelectedNode(node); setFocusMode(null) }}
          edgeStyle={edgeStyle}
          analytics={graph.analytics}
          aliveIds={showTimeline ? aliveIds : null}
          focusIds={focusIds}
          communityMap={showCommunities ? communityMap : null}
          showCommunities={showCommunities}
          layerMap={showLayers ? layerMap : null}
          showLayers={showLayers}
          executionPulses={executionPulses}
        />
      )}

      {graph && <EdgeStyleSelector value={edgeStyle} onChange={setEdgeStyle} />}

      {graph && (
        <button
          onClick={() => setShowSearch(true)}
          title="Ctrl+K"
          style={{
            position: 'fixed', top: 16, left: '50%', transform: 'translateX(-50%)',
            background: 'rgba(8,8,16,0.85)', border: '1px solid #1e293b',
            color: '#475569', borderRadius: 20, padding: '5px 18px',
            fontSize: 12, cursor: 'pointer', zIndex: 201,
            display: 'flex', alignItems: 'center', gap: 8,
          }}
        >
          <span>⌕</span>
          <span>Search nodes</span>
          <span style={{ fontSize: 10, color: '#1e3a5f', marginLeft: 4 }}>Ctrl+K</span>
        </button>
      )}

      {graph && communityMap && (
        <button
          onClick={() => { setShowCommunities(s => !s); setShowLayers(false) }}
          style={{
            position: 'fixed', bottom: 16, right: 310,
            background: showCommunities ? '#6366f118' : 'rgba(8,8,16,0.85)',
            border: `1px solid ${showCommunities ? '#6366f1' : '#1e293b'}`,
            color: showCommunities ? '#6366f1' : '#64748b',
            borderRadius: 20, padding: '5px 14px', fontSize: 11,
            cursor: 'pointer', letterSpacing: '0.05em', zIndex: 201,
          }}
        >
          ◉ modules
        </button>
      )}

      {graph && layerMap && (
        <button
          onClick={() => { setShowLayers(s => !s); setShowCommunities(false) }}
          style={{
            position: 'fixed', bottom: 16, right: 460,
            background: showLayers ? '#3b82f618' : 'rgba(8,8,16,0.85)',
            border: `1px solid ${showLayers ? '#3b82f6' : '#1e293b'}`,
            color: showLayers ? '#3b82f6' : '#64748b',
            borderRadius: 20, padding: '5px 14px', fontSize: 11,
            cursor: 'pointer', letterSpacing: '0.05em', zIndex: 201,
          }}
        >
          ◈ layers
        </button>
      )}

      {showCommunities && communityMap && (
        <CommunityLegend communityMap={communityMap} nodes={graph?.nodes} />
      )}

      {showLayers && layerMap && <LayerLegend />}

      {graph && (
        <button
          onClick={handleToggleTimeline}
          style={{
            position: 'fixed', bottom: showTimeline ? 110 : 16, right: 160,
            background: showTimeline ? '#06b6d418' : 'rgba(8,8,16,0.85)',
            border: `1px solid ${showTimeline ? '#06b6d4' : '#1e293b'}`,
            color: showTimeline ? '#06b6d4' : '#64748b',
            borderRadius: 20, padding: '5px 14px', fontSize: 11,
            cursor: 'pointer', letterSpacing: '0.05em', zIndex: 201,
            transition: 'bottom 0.2s',
          }}
        >
          {timelineLoading ? 'loading…' : showTimeline ? '⏱ timeline on' : '⏱ timeline'}
        </button>
      )}

      {selectedNode && (
        <NodeInfo
          node={selectedNode}
          onClose={() => { setSelectedNode(null); setFocusMode(null) }}
          focusMode={focusMode}
          onFocusMode={setFocusMode}
          graph={graph}
          layerMap={layerMap}
          onSimulate={simulateExecution}
          simulating={executionPulses != null}
        />
      )}

      {showSearch && graph && (
        <Search
          graph={graph}
          onSelect={node => { setSelectedNode(node); setFocusMode(null) }}
          onClose={() => setShowSearch(false)}
        />
      )}

      {showTimeline && (
        <Timeline
          timeline={timeline}
          index={index}
          onIndex={setIndex}
          currentCommit={currentCommit}
          onClose={() => setShowTimeline(false)}
        />
      )}

      {graph && (
        <div style={{
          position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)',
          fontSize: 11, color: '#334155', padding: '5px 14px',
          background: 'rgba(8,8,16,0.8)', borderRadius: 20, border: '1px solid #1e293b',
          pointerEvents: 'none',
        }}>
          {graph.stats.nodes} nodes · {graph.stats.edges} edges
        </div>
      )}
    </div>
  )
}
