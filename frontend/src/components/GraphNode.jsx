import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Text } from '@react-three/drei'
import * as THREE from 'three'

// Layer gradient: blue (core/foundation) → cyan → green → yellow → red (application)
const LAYER_STOPS = ['#3b82f6', '#06b6d4', '#22d3ee', '#4ade80', '#a3e635', '#fbbf24', '#f97316', '#ef4444']

export function layerColor(t) {  // t ∈ [0, 1]
  const n = LAYER_STOPS.length - 1
  const i = Math.min(Math.floor(t * n), n - 1)
  const f = t * n - i
  const a = new THREE.Color(LAYER_STOPS[i])
  const b = new THREE.Color(LAYER_STOPS[i + 1])
  return '#' + a.lerp(b, f).getHexString()
}

// 12 visually distinct community colors
export const COMMUNITY_COLORS = [
  '#e11d48', '#f97316', '#eab308', '#22c55e',
  '#06b6d4', '#6366f1', '#a855f7', '#ec4899',
  '#14b8a6', '#84cc16', '#0ea5e9', '#f43f5e',
]

export const NODE_COLORS = {
  project:  '#d946ef',
  folder:   '#818cf8',
  file:     '#22d3ee',
  class:    '#4ade80',
  function: '#fbbf24',
  method:   '#fb923c',
  unknown:  '#64748b',
}

const NODE_EMISSIVE = {
  project:  '#d946ef',
  folder:   '#818cf8',
  file:     '#22d3ee',
  class:    '#4ade80',
  function: '#fbbf24',
  method:   '#fb923c',
  unknown:  '#475569',
}

// Базовая интенсивность emissive по типу — мелкие узлы ярче чтобы bloom их видел
const NODE_EMISSIVE_INTENSITY = {
  project:  1.4,
  folder:   1.0,
  file:     0.9,
  class:    1.6,
  function: 2.0,
  method:   2.2,
  unknown:  0.6,
}

const NODE_BASE_SIZES = {
  project:  5.5,
  folder:   3,
  file:     1.8,
  class:    1.2,
  function: 0.85,
  method:   0.65,
}

const LOD_VISIBLE = {
  far:      new Set(['project', 'folder']),
  medium:   new Set(['project', 'folder', 'file']),
  near:     new Set(['project', 'folder', 'file', 'class']),
  veryNear: new Set(['project', 'folder', 'file', 'class', 'function', 'method', 'unknown']),
}

const NO_RAYCAST = () => null

function _mixColor(a, b, t) {
  const ca = new THREE.Color(a), cb = new THREE.Color(b)
  return '#' + ca.lerp(cb, Math.min(1, Math.max(0, t))).getHexString()
}

function nodeSize(node) {
  if (node.type === 'file' && node.line_count > 0)
    return Math.max(1.0, Math.min(4.2, 0.9 + Math.log(node.line_count) * 0.38))
  return NODE_BASE_SIZES[node.type] ?? 1
}

// ── Project ───────────────────────────────────────────────────────────────────
function ProjectVisual({ color, emissive, hovered, size, baseIntensity, dimmed }) {
  const ring1 = useRef()
  const ring2 = useRef()
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    if (ring1.current) { ring1.current.rotation.z = t * 0.4; ring1.current.rotation.x = Math.PI / 2 + Math.sin(t * 0.25) * 0.3 }
    if (ring2.current) { ring2.current.rotation.z = -t * 0.28; ring2.current.rotation.y = t * 0.18 }
  })
  return (
    <>
      <mesh raycast={NO_RAYCAST}>
        <icosahedronGeometry args={[size, 1]} />
        <meshStandardMaterial color={color} emissive={emissive}
          emissiveIntensity={dimmed ? 0.1 : hovered ? 3.0 : baseIntensity} roughness={0.1} metalness={0.85}
          transparent opacity={dimmed ? 0.12 : 1} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ring1} raycast={NO_RAYCAST}>
        <torusGeometry args={[size * 2.2, 0.2, 14, 90]} />
        <meshBasicMaterial color={color} transparent opacity={dimmed ? 0.05 : 0.75} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={ring2} raycast={NO_RAYCAST}>
        <torusGeometry args={[size * 3.2, 0.07, 8, 90]} />
        <meshBasicMaterial color="#e879f9" transparent opacity={dimmed ? 0.02 : 0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh raycast={NO_RAYCAST}>
        <sphereGeometry args={[size * 1.8, 16, 16]} />
        <meshBasicMaterial color={color} transparent opacity={dimmed ? 0.01 : 0.05} side={THREE.DoubleSide} />
      </mesh>
    </>
  )
}

// ── Folder ────────────────────────────────────────────────────────────────────
function FolderVisual({ color, emissive, hovered, size, baseIntensity, dimmed }) {
  const wireRef = useRef()
  useFrame(({ clock }) => { if (wireRef.current) wireRef.current.rotation.y = clock.elapsedTime * 0.35 })
  return (
    <>
      <mesh raycast={NO_RAYCAST}>
        <sphereGeometry args={[size * 0.65, 14, 14]} />
        <meshStandardMaterial color={color} emissive={emissive}
          emissiveIntensity={dimmed ? 0.1 : hovered ? 2.8 : baseIntensity} roughness={0.15} metalness={0.7}
          transparent opacity={dimmed ? 0.1 : 0.9} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={wireRef} raycast={NO_RAYCAST}>
        <icosahedronGeometry args={[size * 1.25, 0]} />
        <meshBasicMaterial color={color} wireframe transparent opacity={dimmed ? 0.04 : 0.35} />
      </mesh>
    </>
  )
}

// ── Default (file / class / function / method) ────────────────────────────────
function DefaultVisual({ color, emissive, hovered, size, baseIntensity, dimmed }) {
  return (
    <>
      <mesh raycast={NO_RAYCAST}>
        <sphereGeometry args={[size, 22, 22]} />
        <meshStandardMaterial color={color} emissive={emissive}
          emissiveIntensity={dimmed ? 0.1 : hovered ? 3.0 : baseIntensity} roughness={0.12} metalness={0.65}
          transparent opacity={dimmed ? 0.1 : 1} side={THREE.DoubleSide} />
      </mesh>
      {hovered && !dimmed && (
        <mesh raycast={NO_RAYCAST}>
          <sphereGeometry args={[size * 1.45, 14, 14]} />
          <meshBasicMaterial color={color} transparent opacity={0.07} side={THREE.DoubleSide} />
        </mesh>
      )}
    </>
  )
}

// ── Волна выполнения (execution playback) ────────────────────────────────────
function ExecutionWave({ size, startMs, color }) {
  const ref = useRef()
  useFrame(() => {
    if (!ref.current) return
    const elapsed = (Date.now() - startMs) / 1000  // seconds since pulse
    if (elapsed < 0 || elapsed > 1.8) {
      ref.current.visible = false
      return
    }
    ref.current.visible = true
    const t = elapsed / 1.8                               // 0→1
    const s = 1 + t * 4                                  // expands outward
    const op = Math.max(0, 1 - t * 1.2)                  // fades out
    ref.current.scale.setScalar(size * s)
    ref.current.material.opacity = op
  })
  return (
    <mesh ref={ref} raycast={NO_RAYCAST}>
      <sphereGeometry args={[1, 14, 14]} />
      <meshBasicMaterial color={color} transparent opacity={0.9} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  )
}

// ── Пульсирующее кольцо цикла ─────────────────────────────────────────────────
function CycleRing({ size }) {
  const ref = useRef()
  useFrame(({ clock }) => {
    if (ref.current) {
      ref.current.material.opacity = 0.4 + 0.5 * Math.abs(Math.sin(clock.elapsedTime * 2.2))
      ref.current.scale.setScalar(1 + 0.08 * Math.sin(clock.elapsedTime * 3))
    }
  })
  return (
    <mesh ref={ref} raycast={NO_RAYCAST}>
      <torusGeometry args={[size * 1.9, 0.25, 12, 60]} />
      <meshBasicMaterial color="#ef4444" transparent opacity={0.7} side={THREE.DoubleSide} />
    </mesh>
  )
}

// ── Главный компонент ─────────────────────────────────────────────────────────
export default function GraphNode({ node, lod, onClick, analytics, aliveIds, focusIds, communityMap, showCommunities, layerMap, showLayers, executionPulseMs }) {
  const groupRef = useRef()
  const [hovered, setHovered] = useState(false)

  const visible  = LOD_VISIBLE[lod]?.has(node.type) ?? true

  // Аналитика
  const isCyclic    = analytics?.cycles?.includes(node.id) ?? false
  const hotspot     = analytics?.hotspots?.[node.id] ?? 0
  const complexity  = analytics?.complexity?.[node.id]?.score ?? 0

  // Цвет: layers > communities > type, hotspot смещает к красному (только в type-режиме)
  const communityId = communityMap?.[node.id] ?? null
  const layerT      = layerMap?.[node.id] ?? null

  const baseColor =
    (showLayers && layerT != null)        ? layerColor(layerT) :
    (showCommunities && communityId != null) ? COMMUNITY_COLORS[communityId % COMMUNITY_COLORS.length] :
    (NODE_COLORS[node.type] ?? NODE_COLORS.unknown)

  const baseEmissive = baseColor
  const noShift = showCommunities || showLayers
  const color    = (!noShift && hotspot > 0.6) ? _mixColor(baseColor, '#ef4444', (hotspot - 0.6) / 0.4) : baseColor
  const emissive = (!noShift && hotspot > 0.6) ? _mixColor(baseEmissive, '#b91c1c', (hotspot - 0.6) / 0.4) : baseEmissive

  // Размер: complexity увеличивает файлы/классы
  const baseSize = nodeSize(node)
  const size     = (node.type === 'file' || node.type === 'class')
    ? baseSize * (1 + complexity * 0.6)
    : baseSize
  const hitSize  = size * (node.type === 'project' ? 3.5 : node.type === 'folder' ? 1.4 : 1.3)

  useFrame(() => {
    if (!groupRef.current) return
    const t = hovered ? 1.35 : 1.0
    groupRef.current.scale.setScalar(THREE.MathUtils.lerp(groupRef.current.scale.x, t, 0.1))
  })

  // Timeline: if aliveIds is set, non-file nodes are always visible; file nodes fade if not alive
  const isAlive = !aliveIds || node.type !== 'file' || aliveIds.has(node.id)
  // Focus mode: dim nodes not in the focused set
  const dimmed = focusIds ? !focusIds.has(node.id) : false

  if (!visible) return null

  const baseIntensity = NODE_EMISSIVE_INTENSITY[node.type] ?? 1.0
  const visual = { color, emissive, hovered, size, baseIntensity, dimmed }

  return (
    <group ref={groupRef} position={[node.x ?? 0, node.y ?? 0, node.z ?? 0]} visible={isAlive}>
      {/* Невидимая hit-зона — единственный объект, который получает события */}
      <mesh
        onClick={e  => { e.stopPropagation(); onClick(node) }}
        onPointerOver={e => { e.stopPropagation(); setHovered(true)  }}
        onPointerOut={e  => { e.stopPropagation(); setHovered(false) }}
      >
        <sphereGeometry args={[hitSize, 10, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>

      {/* Визуальные меши — raycast отключён */}
      {node.type === 'project' ? <ProjectVisual {...visual} />
        : node.type === 'folder' ? <FolderVisual {...visual} />
        : <DefaultVisual {...visual} />}

      {/* Красное кольцо для циклических зависимостей */}
      {isCyclic && <CycleRing size={size} />}

      {/* Волна execution playback */}
      {executionPulseMs != null && (
        <ExecutionWave key={executionPulseMs} size={size} startMs={executionPulseMs} color={color} />
      )}

      {hovered && (
        <Text
          position={[0, size * (node.type === 'project' ? 3.8 : 2.4), 0]}
          fontSize={node.type === 'project' ? 4.5 : node.type === 'folder' ? 3.2 : 2.2}
          color="white" anchorX="center" anchorY="bottom"
          outlineWidth={0.25} outlineColor="#0a0a0f"
          raycast={NO_RAYCAST}
        >
          {node.label}
        </Text>
      )}
    </group>
  )
}
