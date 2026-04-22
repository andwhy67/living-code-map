import { useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import GraphNode from './GraphNode'
import GraphEdges from './GraphEdges'

function getLod(dist) {
  if (dist > 220) return 'far'
  if (dist > 110) return 'medium'
  if (dist > 50)  return 'near'
  return 'veryNear'
}

function Scene({ nodes, edges, byId, onNodeClick, edgeStyle, analytics, aliveIds, focusIds, communityMap, showCommunities, layerMap, showLayers, executionPulses }) {
  const [lod, setLod] = useState('medium')

  useFrame(({ camera }) => {
    const newLod = getLod(camera.position.length())
    if (newLod !== lod) setLod(newLod)
  })

  return (
    <>
      <GraphEdges edges={edges} byId={byId} style={edgeStyle} focusIds={focusIds} />
      {nodes.map(node => (
        <GraphNode key={node.id} node={node} lod={lod} onClick={onNodeClick} analytics={analytics} aliveIds={aliveIds} focusIds={focusIds} communityMap={communityMap} showCommunities={showCommunities} layerMap={layerMap} showLayers={showLayers} executionPulseMs={executionPulses?.[node.id]} />
      ))}
    </>
  )
}

export default function Universe({ graph, onNodeClick, edgeStyle, analytics, aliveIds, focusIds, communityMap, showCommunities, layerMap, showLayers, executionPulses }) {
  const { nodes, edges, byId } = graph

  return (
    <Canvas
      camera={{ position: [0, 0, 250], fov: 60, near: 0.1, far: 5000 }}
      style={{ position: 'fixed', inset: 0 }}
      gl={{ antialias: true, toneMapping: 4 /* ACESFilmic */ }}
    >
      <color attach="background" args={['#05050f']} />

      <ambientLight intensity={0.2} />
      <pointLight position={[200,  200,  200]} intensity={2}   color="#ffffff" />
      <pointLight position={[-150, -100, -150]} intensity={1}  color="#818cf8" />
      <pointLight position={[0,   -200,  100]} intensity={0.8} color="#d946ef" />

      <Stars radius={900} depth={250} count={6000} factor={5} fade saturation={0.5} />

      <Scene nodes={nodes} edges={edges} byId={byId} onNodeClick={onNodeClick} edgeStyle={edgeStyle} analytics={analytics} aliveIds={aliveIds} focusIds={focusIds} communityMap={communityMap} showCommunities={showCommunities} layerMap={layerMap} showLayers={showLayers} executionPulses={executionPulses} />

      <EffectComposer>
        <Bloom
          intensity={1.8}
          luminanceThreshold={0.15}
          luminanceSmoothing={0.85}
          mipmapBlur
          radius={0.7}
        />
      </EffectComposer>

      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.06}
        rotateSpeed={0.6}
        zoomSpeed={1.2}
        zoomToCursor
        minDistance={10}
        maxDistance={2000}
      />
    </Canvas>
  )
}
