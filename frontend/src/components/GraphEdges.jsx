import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import * as THREE from 'three'

const IMPORTS_COLOR  = '#f97316'
const CONTAINS_COLOR = '#1e40af'
const CALLS_COLOR    = '#2dd4bf'

// ── Helpers ───────────────────────────────────────────────────────────────────

function edgeColor(type) {
  if (type === 'imports') return IMPORTS_COLOR
  if (type === 'calls')   return CALLS_COLOR
  return CONTAINS_COLOR
}

function buildCurve(src, tgt, edge) {
  const srcV = new THREE.Vector3(src.x ?? 0, src.y ?? 0, src.z ?? 0)
  const tgtV = new THREE.Vector3(tgt.x ?? 0, tgt.y ?? 0, tgt.z ?? 0)
  const mid  = srcV.clone().add(tgtV).multiplyScalar(0.5)
  const dist = srcV.distanceTo(tgtV)

  const outward = mid.clone().normalize()
  // imports — наружу, calls — слегка наружу, contains — внутрь
  const bow = edge.type === 'imports' ? dist * 0.45 : edge.type === 'calls' ? dist * 0.3 : dist * 0.18
  const ctrl = mid.clone().add(outward.multiplyScalar(bow))

  return new THREE.QuadraticBezierCurve3(srcV, ctrl, tgtV)
}

function resolveEdges(edges, byId) {
  return edges.flatMap(edge => {
    const src = byId[edge.source]
    const tgt = byId[edge.target]
    return src && tgt ? [{ edge, src, tgt }] : []
  })
}

// ── Mode: Lines (прямые, текущий) ─────────────────────────────────────────────
function StraightEdges({ edges, byId, opacityMul = 1 }) {
  const importsMat = useRef()
  const callsMat   = useRef()

  const { containsGeo, importsGeo, callsGeo } = useMemo(() => {
    const c = [], i = [], k = []
    for (const edge of edges) {
      const src = byId[edge.source], tgt = byId[edge.target]
      if (!src || !tgt) continue
      const pos = [src.x ?? 0, src.y ?? 0, src.z ?? 0, tgt.x ?? 0, tgt.y ?? 0, tgt.z ?? 0]
      if (edge.type === 'imports') i.push(...pos)
      else if (edge.type === 'calls') k.push(...pos)
      else c.push(...pos)
    }
    const make = pos => {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      return g
    }
    return { containsGeo: make(c), importsGeo: make(i), callsGeo: make(k) }
  }, [edges, byId])

  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (importsMat.current)
      importsMat.current.opacity = opacityMul * (0.3 + 0.35 * Math.abs(Math.sin(t * 1.4)))
    if (callsMat.current)
      callsMat.current.opacity = opacityMul * (0.25 + 0.3 * Math.abs(Math.sin(t * 2.2 + 1)))
  })

  return (
    <>
      <lineSegments geometry={containsGeo}>
        <lineBasicMaterial color={CONTAINS_COLOR} transparent opacity={0.12 * opacityMul} />
      </lineSegments>
      <lineSegments geometry={importsGeo}>
        <lineBasicMaterial ref={importsMat} color={IMPORTS_COLOR} transparent opacity={0.5 * opacityMul} />
      </lineSegments>
      <lineSegments geometry={callsGeo}>
        <lineBasicMaterial ref={callsMat} color={CALLS_COLOR} transparent opacity={0.4 * opacityMul} />
      </lineSegments>
    </>
  )
}

// ── Mode: Flow (кривые Безье) ─────────────────────────────────────────────────
function CurvedEdges({ edges, byId, opacityMul = 1 }) {
  const resolved = useMemo(() => resolveEdges(edges, byId), [edges, byId])

  const curves = useMemo(() =>
    resolved.map(({ edge, src, tgt }) => ({
      points: buildCurve(src, tgt, edge).getPoints(28),
      type:   edge.type,
      key:    edge.source + edge.target,
    }))
  , [resolved])

  return curves.map(({ points, type, key }) => (
    <Line
      key={key}
      points={points}
      color={edgeColor(type)}
      transparent
      opacity={opacityMul * (type === 'imports' ? 0.65 : type === 'calls' ? 0.55 : 0.22)}
      lineWidth={type === 'imports' ? 1.4 : type === 'calls' ? 1.1 : 0.7}
    />
  ))
}

// ── Mode: Cosmos (3D трубки) ──────────────────────────────────────────────────
function TubeEdges({ edges, byId, opacityMul = 1 }) {
  const meshes = useMemo(() =>
    resolveEdges(edges, byId).map(({ edge, src, tgt }) => {
      const curve  = buildCurve(src, tgt, edge)
      const radius = edge.type === 'imports' ? 0.22 : edge.type === 'calls' ? 0.15 : 0.08
      return {
        geo:  new THREE.TubeGeometry(curve, 24, radius, 6, false),
        type: edge.type,
        key:  edge.source + edge.target,
      }
    })
  , [edges, byId])

  return meshes.map(({ geo, type, key }) => (
    <mesh key={key} geometry={geo}>
      <meshStandardMaterial
        color={edgeColor(type)}
        emissive={edgeColor(type)}
        emissiveIntensity={type === 'imports' ? 1.0 : type === 'calls' ? 0.8 : 0.35}
        transparent opacity={opacityMul * (type === 'imports' ? 0.75 : type === 'calls' ? 0.6 : 0.35)}
        roughness={0.2} metalness={0.5}
      />
    </mesh>
  ))
}

// ── Экспорт ───────────────────────────────────────────────────────────────────
export default function GraphEdges({ edges, byId, style = 'lines', focusIds }) {
  // When focus mode is active, split edges into focused and dimmed
  const { focused, dimmed } = focusIds
    ? {
        focused: edges.filter(e => focusIds.has(e.source) && focusIds.has(e.target)),
        dimmed:  edges.filter(e => !focusIds.has(e.source) || !focusIds.has(e.target)),
      }
    : { focused: edges, dimmed: [] }

  const Comp = style === 'flow' ? CurvedEdges : style === 'cosmos' ? TubeEdges : StraightEdges

  return (
    <>
      {dimmed.length  > 0 && <Comp edges={dimmed}  byId={byId} opacityMul={0.05} />}
      {focused.length > 0 && <Comp edges={focused} byId={byId} opacityMul={1.0}  />}
    </>
  )
}
