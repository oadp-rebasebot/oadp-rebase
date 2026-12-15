/**
 * Mirrors the JSON contract emitted by tools/rebase-status (RenderJSON).
 * The Go side pins the contract with render_json_test.go — if you change
 * field names here, change them there (and vice versa) in the same commit.
 */
export interface CheckResult {
  status: 'ok' | 'fail' | 'warn' | 'skip' | 'na'
  summary: string
}

export interface DepSync {
  module: string
  org: string
  repo: string
  have: string
  head: string
  in_sync: boolean
  commits?: { sha: string; message: string }[]
}

export interface GoModDrift {
  module: string
  downstream: string
  upstream: string
}

export interface Issue {
  severity: 'error' | 'warning'
  message: string
}

export interface RepoData {
  repo: string
  branch: string
  wave: number
  skip: boolean
  upstream?: string
  checks: Record<string, CheckResult>
  dep_syncs?: DepSync[]
  gomod_drifts?: GoModDrift[]
  issues?: Issue[]
  cves?: CveRepoSummary
  pr_checks?: PRChecks
  branch_checks?: ChecksStatus
  branch_e2e?: BranchE2E
  /** Commits in the configured upstream ref missing from the downstream
   *  branch. Present only for repos with an upstream configured. */
  upstream_behind_by?: number
}

export interface DAGMetadata {
  branches: string[]
  generated_at: string
  default_branch: string
  revision?: string
}

export interface CvePR {
  org: string
  repo: string
  number: number
  title: string
  url: string
  created: string
}

export interface CveFinding {
  id: string
  severity: 'CRITICAL' | 'HIGH'
  package: string
  installed_version: string
  fixed_version: string
}

export interface PrCheckContext {
  name: string
  url: string
  e2e: boolean
}

export interface ChecksStatus {
  total: number
  passing: number
  failing: PrCheckContext[]
  pending: PrCheckContext[]
}

export interface PRChecks extends ChecksStatus {
  pr: number
}

export interface BranchE2EJob {
  name: string
  /** prow Result: SUCCESS | FAILURE | ERROR | PENDING | UNKNOWN */
  result: string
  /** RFC3339; empty when the build history was unreadable */
  started: string
  url: string
}

export interface BranchE2E {
  total: number
  passing: number
  failing: number
  jobs: BranchE2EJob[]
}

export interface CveRepoSummary {
  critical: number
  high: number
  fixable: number
  findings: CveFinding[]
  /** When this repo was last scanned. Absent on snapshots published before
   *  per-repo scan ages were recorded. */
  scanned_at?: string
}

export interface BranchData {
  repos: RepoData[]
  cve_prs: CvePR[]
}

export type RepoStatus = 'done' | 'prog' | 'need' | 'skip'
