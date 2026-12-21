import type { BranchE2E, ChecksStatus, PRChecks, RepoData } from './types'

export type CheckRowKind = 'failing' | 'pending'

export interface CheckRow {
  name: string
  url?: string
  e2e?: boolean
  /** prow Result, when the row comes from a periodic e2e job */
  result?: string
  /** RFC3339, when the row comes from a periodic e2e job */
  started?: string
  kind: CheckRowKind
}

export interface CheckGroup {
  id: 'pr' | 'branch' | 'e2e'
  title: string
  failing: CheckRow[]
  pending: CheckRow[]
  passing: number
  total: number
}

export type RepoChecksLike = Pick<RepoData, 'pr_checks' | 'branch_checks' | 'branch_e2e'>

/** prow results that mean the job failed. PENDING/UNKNOWN count as neither. */
export function isFailureResult(result: string): boolean {
  const r = result.toUpperCase()
  return r === 'FAILURE' || r === 'ERROR'
}

export function shortE2EJobName(name: string): string {
  return name.replace(/^periodic-ci-/, '').replace(/-periodic$/, '')
}

/**
 * Normalizes the three CI signals on a repo into ordered groups for the
 * card's checks strip: open rebase PR rollup, branch-tip post-merge rollup,
 * and the branch's nightly periodic e2e. Groups with no reported checks are
 * omitted.
 */
export function checkGroups(repo: RepoChecksLike): CheckGroup[] {
  const groups: CheckGroup[] = []

  const rollupGroup = (id: 'pr' | 'branch', title: string, c?: ChecksStatus) => {
    if (!c) return
    const failing = (c.failing ?? []).map(ctx => ({ ...ctx, kind: 'failing' as const }))
    const pending = (c.pending ?? []).map(ctx => ({ ...ctx, kind: 'pending' as const }))
    if (failing.length === 0 && pending.length === 0 && c.passing === 0) return
    groups.push({ id, title, failing, pending, passing: c.passing, total: c.total })
  }

  if (repo.pr_checks) {
    rollupGroup('pr', `Rebase PR #${repo.pr_checks.pr}`, repo.pr_checks)
  }
  rollupGroup('branch', 'Branch tip (post-merge)', repo.branch_checks)

  const be = repo.branch_e2e
  if (be && be.jobs.length > 0) {
    const failing: CheckRow[] = []
    const pending: CheckRow[] = []
    for (const j of be.jobs) {
      if (isFailureResult(j.result)) {
        failing.push({ name: j.name, url: j.url, result: j.result, started: j.started, kind: 'failing' })
      } else if (j.result.toUpperCase() !== 'SUCCESS') {
        pending.push({ name: j.name, url: j.url, result: j.result, started: j.started, kind: 'pending' })
      }
    }
    groups.push({ id: 'e2e', title: 'Branch e2e (nightly)', failing, pending, passing: be.passing, total: be.total })
  }

  return groups
}

export type ChecksOverall = 'fail' | 'pending' | 'ok' | 'none'

export function overallChecksState(groups: CheckGroup[]): ChecksOverall {
  if (groups.length === 0) return 'none'
  if (groups.some(g => g.failing.length > 0)) return 'fail'
  if (groups.some(g => g.pending.length > 0)) return 'pending'
  return 'ok'
}

export function totalFailing(groups: CheckGroup[]): number {
  return groups.reduce((n, g) => n + g.failing.length, 0)
}
