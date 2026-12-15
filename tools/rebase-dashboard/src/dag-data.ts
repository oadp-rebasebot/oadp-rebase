import type { RepoData, RepoStatus } from './types'

export function classifyStatus(repo: RepoData): RepoStatus {
  if (repo.skip) return 'skip'
  if (repo.checks?.open_pr?.status === 'ok') return 'prog'
  const depStatus = repo.checks?.dep_sync?.status
  if (depStatus === 'fail' || depStatus === 'warn') return 'need'
  return 'done'
}

export function deriveLabel(repoFullName: string): string {
  const parts = repoFullName.split('/')
  return parts.length > 1 ? parts.slice(1).join('/') : repoFullName
}

export function deriveOrg(repoFullName: string): string {
  return repoFullName.split('/')[0] ?? ''
}

export interface UpstreamRef {
  /** e.g. "velero-io/velero" */
  orgRepo: string
  /** e.g. "v1.18.2-rc.2" (may be empty) */
  ref: string
  url: string
}

/**
 * Parses the "org/repo @ ref" upstream string from the snapshot.
 * Returns null for repos without an upstream source (hooks-only
 * downstream-only repos, emitted as "" by rebase-status).
 */
export function parseUpstream(upstream: string | undefined): UpstreamRef | null {
  if (!upstream) return null
  const trimmed = upstream.trim()
  if (trimmed === '') return null

  const idx = trimmed.indexOf(' @ ')
  let orgRepo = idx === -1 ? trimmed : trimmed.slice(0, idx)
  const ref = idx === -1 ? '' : trimmed.slice(idx + 3).trim()
  orgRepo = orgRepo.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\/+$/, '')
  if (orgRepo === '') return null

  // Do not encode the ref — refs may contain slashes (e.g. "release/1.18")
  // and GitHub resolves /tree/<ref> with the remainder of the path as the ref.
  const url = ref
    ? `https://github.com/${orgRepo}/tree/${ref}`
    : `https://github.com/${orgRepo}`
  return { orgRepo, ref, url }
}

export function isPlugin(repoFullName: string): boolean {
  return deriveLabel(repoFullName).includes('plugin')
}

interface CytoscapeNode {
  data: Record<string, unknown>
  classes?: string
}

interface CytoscapeEdge {
  data: { id: string; source: string; target: string; inSync: boolean; module: string }
}

export function transformData(repos: RepoData[]): { nodes: CytoscapeNode[]; edges: CytoscapeEdge[] } {
  const repoIds = new Set(repos.map(r => r.repo))

  const waves = [...new Set(repos.map(r => r.wave))].sort((a, b) => a - b)
  const waveNodes: CytoscapeNode[] = waves.map(w => ({
    data: { id: `wave-${w}`, label: `Wave ${w}` },
    classes: 'wave-group',
  }))

  const nodes: CytoscapeNode[] = [
    ...waveNodes,
    ...repos.map(r => ({
      data: {
        id: r.repo,
        label: deriveLabel(r.repo),
        wave: r.wave,
        parent: `wave-${r.wave}`,
        status: classifyStatus(r),
        prSummary: r.checks?.open_pr?.summary || '',
        fullData: r,
      },
    })),
  ]

  const edgeSet = new Set<string>()
  const edges: CytoscapeEdge[] = []
  for (const r of repos) {
    for (const dep of r.dep_syncs || []) {
      const sourceId = `${dep.org}/${dep.repo}`
      if (!repoIds.has(sourceId)) continue
      const edgeKey = `${sourceId}->${r.repo}`
      if (edgeSet.has(edgeKey)) continue
      edgeSet.add(edgeKey)
      edges.push({
        data: {
          id: edgeKey,
          source: sourceId,
          target: r.repo,
          inSync: dep.in_sync,
          module: dep.module,
        },
      })
    }
  }

  return { nodes, edges }
}
