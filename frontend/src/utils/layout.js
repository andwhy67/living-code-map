import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
} from 'd3-force-3d'

export function computeLayout(nodes, edges) {
  if (!nodes.length) return []

  const nodesCopy = nodes.map(n => ({ ...n }))

  // Два типа рёбер с разными силами
  const importLinks  = edges.filter(e => e.type === 'imports')
    .map(e => ({ source: e.source, target: e.target, _type: 'imports' }))
  const containsLinks = edges.filter(e => e.type !== 'imports')
    .map(e => ({ source: e.source, target: e.target, _type: 'contains' }))

  const sim = forceSimulation(nodesCopy, 3)
    // Imports — сильное притяжение: связанные файлы кластеризуются
    .force('imports', forceLink(importLinks)
      .id(d => d.id)
      .distance(25)
      .strength(0.9))
    // Contains — слабое: папки группируют, но не сжимают
    .force('contains', forceLink(containsLinks)
      .id(d => d.id)
      .distance(55)
      .strength(0.15))
    // Отталкивание — крупные узлы (project/folder) отталкивают сильнее
    .force('charge', forceManyBody()
      .strength(d => {
        if (d.type === 'project') return -400
        if (d.type === 'folder')  return -200
        if (d.type === 'file')    return -80
        return -30
      }))
    .force('center', forceCenter(0, 0, 0))
    .force('collide', forceCollide()
      .radius(d => {
        if (d.type === 'project') return 18
        if (d.type === 'folder')  return 10
        if (d.type === 'file')    return 6
        return 3
      }))
    .stop()

  for (let i = 0; i < 400; i++) sim.tick()

  return nodesCopy
}
