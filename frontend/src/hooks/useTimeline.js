import { useState, useCallback } from 'react'

export function useTimeline(repoId) {
  const [timeline, setTimeline] = useState(null)  // { commits, total }
  const [index, setIndex]       = useState(0)
  const [loading, setLoading]   = useState(false)
  const [error, setError]       = useState(null)

  const load = useCallback(async (id) => {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      const res  = await fetch(`/api/v1/repos/${id}/timeline`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.detail || 'Timeline fetch failed')
      setTimeline(data)
      setIndex(data.commits.length - 1)  // start at latest commit
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  // Set of file IDs alive at current commit index
  const aliveIds = (() => {
    if (!timeline) return null
    const alive = new Set()
    for (let i = 0; i <= index; i++) {
      const commit = timeline.commits[i]
      for (const [fileId, status] of Object.entries(commit.changes ?? {})) {
        if (status === 'added' || status === 'modified') alive.add(fileId)
        else if (status === 'deleted') alive.delete(fileId)
      }
    }
    return alive
  })()

  const currentCommit = timeline?.commits[index] ?? null

  return { timeline, index, setIndex, aliveIds, currentCommit, load, loading, error }
}
