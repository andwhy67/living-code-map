import { useState, useEffect, useCallback, useRef } from 'react'
import { computeLayout } from '../utils/layout'

const ACTIVE_STATUSES = new Set(['pending', 'cloning'])

async function apiFetch(path, options) {
  const r = await fetch(`/api/v1${path}`, options)
  if (!r.ok) {
    const body = await r.json().catch(() => ({}))
    throw new Error(body.detail ?? `HTTP ${r.status}`)
  }
  return r.json()
}

export function useGraph(repoId) {
  const [repos, setRepos]   = useState([])
  const [graph, setGraph]   = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError]   = useState(null)
  const pollRef = useRef(null)

  const refreshRepos = useCallback(async () => {
    const data = await apiFetch('/repos/').catch(() => [])
    setRepos(data)
    return data
  }, [])

  // Автополлинг пока есть репо в активных статусах
  useEffect(() => {
    const tick = async () => {
      const data = await refreshRepos()
      const hasActive = data.some(r => ACTIVE_STATUSES.has(r.status))
      pollRef.current = setTimeout(tick, hasActive ? 1500 : 5000)
    }
    tick()
    return () => clearTimeout(pollRef.current)
  }, [refreshRepos])

  // Загружаем граф когда меняется repoId
  useEffect(() => {
    if (!repoId) { setGraph(null); return }
    setLoading(true)
    setError(null)
    apiFetch(`/repos/${repoId}/graph`)
      .then(data => {
        if (!data.nodes?.length) {
          setError('Graph is empty — нажми Build Graph')
          setGraph(null)
          return
        }
        const positioned = computeLayout(data.nodes, data.edges)
        const byId = Object.fromEntries(positioned.map(n => [n.id, n]))
        setGraph({ nodes: positioned, edges: data.edges, stats: data.stats, byId })
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [repoId])

  const addRepo = useCallback(async (url) => {
    const repo = await apiFetch('/repos/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    await refreshRepos()
    return repo
  }, [refreshRepos])

  const parseRepo = useCallback(async (id) => {
    await apiFetch(`/repos/${id}/parse`, { method: 'POST' })
    // Поллим пока parsed_at не появится
    const wait = () => setTimeout(async () => {
      const data = await refreshRepos()
      const repo = data.find(r => r.id === id)
      if (repo && !repo.parsed_at && !repo.parse_error) wait()
    }, 1500)
    wait()
  }, [refreshRepos])

  const buildGraph = useCallback(async (id) => {
    await apiFetch(`/repos/${id}/graph/build`, { method: 'POST' })
  }, [])

  const computeAnalytics = useCallback(async (id) => {
    await apiFetch(`/repos/${id}/analytics/compute`, { method: 'POST' })
    // Поллим пока ready не станет true
    const poll = async (attempt = 0) => {
      if (attempt > 20) return
      const data = await apiFetch(`/repos/${id}/analytics`).catch(() => null)
      if (data?.ready) {
        setGraph(prev => prev ? { ...prev, analytics: data } : prev)
      } else {
        setTimeout(() => poll(attempt + 1), 1500)
      }
    }
    poll()
  }, [])

  const loadGraph = useCallback(async (id) => {
    setLoading(true)
    setError(null)
    apiFetch(`/repos/${id}/graph`)
      .then(data => {
        if (!data.nodes?.length) { setError('Graph is empty'); setGraph(null); return }
        const positioned = computeLayout(data.nodes, data.edges)
        const byId = Object.fromEntries(positioned.map(n => [n.id, n]))
        setGraph({ nodes: positioned, edges: data.edges, stats: data.stats, byId })
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return { repos, graph, loading, error, addRepo, parseRepo, buildGraph, loadGraph, computeAnalytics }
}
