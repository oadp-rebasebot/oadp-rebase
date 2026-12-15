import { useMemo, useState, useCallback, useRef, useEffect } from 'react'
import type { RepoData } from '../types'
import { getDepIds, getDependents } from '../layout'
import { colors } from '../styles/theme'

export interface Line {
  fromId: string
  toId: string
  inSync: boolean
}

export function useConnectorLines(repos: RepoData[]) {
  const [hoveredRepo, setHoveredRepo] = useState<string | null>(null)
  const [lines, setLines] = useState<Line[]>([])
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map())
  const containerRef = useRef<HTMLDivElement>(null)

  const repoSet = useMemo(() => new Set(repos.map(r => r.repo)), [repos])

  const highlighted = useMemo(() => {
    if (!hoveredRepo) return new Set<string>()
    const repo = repos.find(r => r.repo === hoveredRepo)
    if (!repo) return new Set<string>()
    const depIds = getDepIds(repo, repoSet)
    const depentIds = getDependents(hoveredRepo, repos, repoSet)
    return new Set([hoveredRepo, ...depIds, ...depentIds])
  }, [hoveredRepo, repos, repoSet])

  const computeLines = useCallback(() => {
    if (!hoveredRepo || !containerRef.current) {
      setLines([])
      return
    }
    const repo = repos.find(r => r.repo === hoveredRepo)
    if (!repo) return

    const containerRect = containerRef.current.getBoundingClientRect()
    const scrollLeft = containerRef.current.scrollLeft
    const scrollTop = containerRef.current.scrollTop
    const newLines: Line[] = []

    for (const d of repo.dep_syncs ?? []) {
      const depId = `${d.org}/${d.repo}`
      if (!repoSet.has(depId)) continue

      const fromEl = cardRefs.current.get(depId)
      const toEl = cardRefs.current.get(hoveredRepo)
      if (!fromEl || !toEl) continue

      const fromRect = fromEl.getBoundingClientRect()
      const toRect = toEl.getBoundingClientRect()

      newLines.push({
        fromId: `${fromRect.right - containerRect.left + scrollLeft},${(fromRect.top + fromRect.bottom) / 2 - containerRect.top + scrollTop}`,
        toId: `${toRect.left - containerRect.left + scrollLeft},${(toRect.top + toRect.bottom) / 2 - containerRect.top + scrollTop}`,
        inSync: d.in_sync,
      })
    }

    const dependents = getDependents(hoveredRepo, repos, repoSet)
    for (const depId of dependents) {
      const depRepo = repos.find(r => r.repo === depId)
      if (!depRepo) continue
      const dep = depRepo.dep_syncs?.find(ds => `${ds.org}/${ds.repo}` === hoveredRepo)
      if (!dep) continue

      const fromEl = cardRefs.current.get(hoveredRepo)
      const toEl = cardRefs.current.get(depId)
      if (!fromEl || !toEl) continue

      const fromRect = fromEl.getBoundingClientRect()
      const toRect = toEl.getBoundingClientRect()

      newLines.push({
        fromId: `${fromRect.right - containerRect.left + scrollLeft},${(fromRect.top + fromRect.bottom) / 2 - containerRect.top + scrollTop}`,
        toId: `${toRect.left - containerRect.left + scrollLeft},${(toRect.top + toRect.bottom) / 2 - containerRect.top + scrollTop}`,
        inSync: dep.in_sync,
      })
    }

    setLines(newLines)
  }, [hoveredRepo, repos, repoSet])

  useEffect(() => {
    computeLines()
  }, [computeLines])

  const handleHover = useCallback((repoId: string | null) => {
    setHoveredRepo(repoId)
  }, [])

  const setCardRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) cardRefs.current.set(id, el)
    else cardRefs.current.delete(id)
  }, [])

  return { containerRef, hoveredRepo, handleHover, setCardRef, highlighted, lines, repoSet }
}
