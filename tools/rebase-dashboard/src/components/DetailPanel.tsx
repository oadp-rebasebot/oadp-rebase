import { useEffect, useState } from 'react'
import type { RepoData, PrCheckContext, BranchE2EJob } from '../types'
import { parseUpstream } from '../dag-data'
import { relativeAge } from '../relativeAge'
import { isFailureResult, shortE2EJobName } from '../checksModel'
import { colors } from '../styles/theme'

interface DetailPanelProps {
  repo: RepoData
  onClose: () => void
}

const statusIcon: Record<string, string> = {
  ok: '✅',
  fail: '❌',
  warn: '⚠️',
  skip: '⏭️',
  na: '➖',
}

const checkMeta: Record<string, { label: string; tip?: string }> = {
  open_pr: { label: 'Rebase PR', tip: 'Open rebase PR from oadp-rebasebot' },
  pr_ci: { label: 'PR CI', tip: 'Check rollup on the open rebase PR head (prow statuses + GitHub Actions), e2e jobs included' },
  branch_ci: { label: 'Branch CI', tip: 'Check rollup on the branch tip (postsubmit image builds, unit tests, push workflows) — post-merge signal' },
  branch_e2e: { label: 'Branch e2e', tip: 'Latest prow periodic e2e builds for the branch (nightly) — branch health, not commit state' },
  config: { label: 'Rebase Config', tip: 'Rebase config file exists in oadp-rebase repo' },
  rebasebot: { label: 'Rebasebot Branch', tip: 'Scratch branch exists in oadp-rebasebot fork' },
  go_version: { label: 'Go Version', tip: 'Go version from go.mod (toolchain if set)' },
  ci_config: { label: 'Prow CI Config', tip: 'ci-operator config exists in openshift/release' },
  dep_sync: { label: 'Dep Sync', tip: 'Internal OADP dependencies are at the latest commit' },
  gomod_drift: { label: 'Go.mod Drift', tip: 'go.mod dependency versions match upstream' },
  konflux: { label: 'Konflux', tip: 'Konflux build config and Dockerfile present' },
  upstream_image: { label: 'Quay Image', tip: 'Container image exists on quay.io' },
  art_config: { label: 'ART Config', tip: 'ocp-build-data build config exists' },
  productized: { label: 'Productized', tip: 'Entry in bundle/image-references' },
}

export function DetailPanel({ repo, onClose }: DetailPanelProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  const prNum = repo.checks?.open_pr?.summary?.replace('#', '')

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: 'absolute', inset: 0,
          background: 'rgba(0,0,0,0.3)',
          zIndex: 100,
        }}
      />
      <div style={{
        position: 'absolute', top: 0, right: 0, bottom: 0,
        width: 380,
        background: colors.surface,
        borderLeft: `1px solid ${colors.border}`,
        zIndex: 101,
        overflowY: 'auto',
        padding: 20,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 600, color: colors.text, margin: 0 }}>
              {repo.repo}
            </h2>
            <div style={{ fontSize: 12, color: colors.muted, marginTop: 2 }}>
              Wave {repo.wave} &middot; {repo.branch}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none', border: 'none', color: colors.muted,
              cursor: 'pointer', fontSize: 18, padding: 4,
            }}
          >
            &times;
          </button>
        </div>

        {repo.upstream ? (() => {
          const parsed = parseUpstream(repo.upstream)
          if (!parsed) return null
          const behind = repo.upstream_behind_by
          return (
            <>
              <div style={{ fontSize: 12, color: colors.muted }}>
                Upstream: <a href={parsed.url} target="_blank" rel="noopener noreferrer" style={{ color: colors.text }}>{repo.upstream}</a>
              </div>
              {behind !== undefined && (
                <div style={{ fontSize: 12, color: behind === 0 ? colors.green : colors.yellow }}>
                  {behind === 0 ? 'In sync with upstream' : `${behind} commit(s) behind upstream — rebase needed`}
                </div>
              )}
            </>
          )
        })() : (
          <div style={{ fontSize: 12, color: colors.yellow }}>
            Hooks-only rebase &mdash; no upstream source configured
          </div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <a
            href={`https://github.com/${repo.repo}/tree/${repo.branch}`}
            target="_blank"
            rel="noopener noreferrer"
            style={linkButtonStyle}
          >
            Repo
          </a>
          {prNum && (
            <a
              href={`https://github.com/${repo.repo}/pull/${prNum}`}
              target="_blank"
              rel="noopener noreferrer"
              style={linkButtonStyle}
            >
              PR #{prNum}
            </a>
          )}
          <a
            href={`https://github.com/oadp-rebasebot/oadp-rebase/blob/oadp-dev/rebase-configs/${repo.repo.replace('/', '_').replace(/-/g, '_')}_${repo.branch}.env.sh`}
            target="_blank"
            rel="noopener noreferrer"
            style={linkButtonStyle}
          >
            Rebase Config
          </a>
          <a
            href={`https://github.com/${repo.repo}/blob/${repo.branch}/go.mod`}
            target="_blank"
            rel="noopener noreferrer"
            style={linkButtonStyle}
          >
            go.mod
          </a>
        </div>

        {repo.pr_checks && (
          <Section title={`PR CI · #${repo.pr_checks.pr}`}>
            {repo.pr_checks.failing.map(c => (
              <PrCheckRow key={`f-${c.name}`} ctx={c} color={colors.red} />
            ))}
            {repo.pr_checks.pending.map(c => (
              <PrCheckRow key={`p-${c.name}`} ctx={c} color={colors.yellow} />
            ))}
            {repo.pr_checks.failing.length === 0 && repo.pr_checks.pending.length === 0 && (
              <div style={{ fontSize: 11, color: colors.green, padding: '3px 0' }}>
                All reported checks passing
              </div>
            )}
            <div style={{ fontSize: 10, color: colors.muted, paddingTop: 4 }}>
              {repo.pr_checks.passing} passing of {repo.pr_checks.total} reported
            </div>
          </Section>
        )}

        {repo.branch_checks && (
          <Section title="Post-Merge CI">
            {repo.branch_checks.failing.map(c => (
              <PrCheckRow key={`bf-${c.name}`} ctx={c} color={colors.red} />
            ))}
            {repo.branch_checks.pending.map(c => (
              <PrCheckRow key={`bp-${c.name}`} ctx={c} color={colors.yellow} />
            ))}
            {repo.branch_checks.failing.length === 0 && repo.branch_checks.pending.length === 0 && (
              <div style={{ fontSize: 11, color: colors.green, padding: '3px 0' }}>
                All post-merge checks passing
              </div>
            )}
            <div style={{ fontSize: 10, color: colors.muted, paddingTop: 4 }}>
              {repo.branch_checks.passing} passing of {repo.branch_checks.total} reported on branch tip
            </div>
          </Section>
        )}

        {repo.branch_e2e && repo.branch_e2e.jobs.length > 0 && (
          <Section title="Branch e2e · nightly">
            {repo.branch_e2e.jobs.map(j => (
              <BranchE2ERow key={j.name} job={j} />
            ))}
            <div style={{ fontSize: 10, color: colors.muted, paddingTop: 4 }}>
              {repo.branch_e2e.passing}/{repo.branch_e2e.total} passing on latest nightly runs
            </div>
          </Section>
        )}

        <Section title="Checks">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <tbody>
              {Object.entries(repo.checks ?? {})
                .filter(([, check]) => check.status !== 'na' && check.status !== 'skip')
                .map(([id, check]) => (
                <tr key={id} style={{ borderBottom: `1px solid ${colors.border}`, position: 'relative' }}>
                  <td style={{ padding: '4px 0', color: colors.muted, cursor: checkMeta[id]?.tip ? 'help' : undefined }}>
                    {checkMeta[id]?.tip ? (
                      <Tip text={checkMeta[id].tip}>{checkMeta[id]?.label ?? id}</Tip>
                    ) : (
                      checkMeta[id]?.label ?? id
                    )}
                  </td>
                  <td style={{ padding: '4px 8px', textAlign: 'center' }}>
                    {statusIcon[check.status] ?? check.status}
                  </td>
                  <td style={{ padding: '4px 0', color: colors.text }}>
                    {check.summary || ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        {repo.dep_syncs && repo.dep_syncs.length > 0 && (
          <Section title="Dependencies">
            {repo.dep_syncs.map(ds => (
              <div key={ds.module} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '4px 0', fontSize: 12,
                borderBottom: `1px solid ${colors.border}`,
              }}>
                <span style={{ color: colors.text }}>{ds.org}/{ds.repo}</span>
                <span style={{ color: ds.in_sync ? colors.green : colors.yellow, fontWeight: 600 }}>
                  {ds.in_sync ? 'synced' : 'behind'}
                </span>
              </div>
            ))}
          </Section>
        )}

        {repo.gomod_drifts && repo.gomod_drifts.length > 0 && (
          <Section title="Go.mod Drift">
            {repo.gomod_drifts.map(d => (
              <div key={d.module} style={{
                fontSize: 11, padding: '3px 0',
                borderBottom: `1px solid ${colors.border}`,
              }}>
                <div style={{ color: colors.muted, marginBottom: 1 }}>{d.module}</div>
                <span style={{ color: colors.yellow }}>{d.downstream}</span>
                <span style={{ color: colors.muted }}> → </span>
                <span style={{ color: colors.green }}>{d.upstream}</span>
              </div>
            ))}
          </Section>
        )}

        {repo.issues && repo.issues.length > 0 && (
          <Section title="Issues">
            {repo.issues.map((iss, i) => (
              <div key={i} style={{
                fontSize: 12, padding: '3px 0',
                color: iss.severity === 'error' ? colors.red : colors.yellow,
              }}>
                {iss.message}
              </div>
            ))}
          </Section>
        )}
      </div>
    </>
  )
}

function BranchE2ERow({ job }: { job: BranchE2EJob }) {
  const r = job.result.toUpperCase()
  const color = r === 'SUCCESS' ? colors.green : isFailureResult(r) ? colors.red : colors.yellow
  const age = job.started ? relativeAge(job.started) : 'unknown'
  const shortName = shortE2EJobName(job.name)

  const inner = (
    <>
      <span style={{ color, fontSize: 9 }}>●</span>
      <span
        title={job.name}
        style={{
          flex: 1, color: colors.text,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }}
      >
        {shortName}
      </span>
      <span style={{ fontSize: 9, color: colors.muted }}>{age}</span>
    </>
  )

  if (!job.url) {
    return <div style={{ ...rowStyle, cursor: 'default' }}>{inner}</div>
  }
  return (
    <a href={job.url} target="_blank" rel="noopener noreferrer" title={job.name} style={{ ...rowStyle, textDecoration: 'none' }}>
      {inner}
    </a>
  )
}

const rowStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8,
  padding: '3px 0', fontSize: 12,
  borderBottom: `1px solid ${colors.border}`,
}

function PrCheckRow({ ctx, color }: { ctx: PrCheckContext; color: string }) {
  return (
    <a
      href={ctx.url}
      target="_blank"
      rel="noopener noreferrer"
      title={ctx.name}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '3px 0', fontSize: 12,
        borderBottom: `1px solid ${colors.border}`,
        textDecoration: 'none',
      }}
    >
      <span style={{ color, fontSize: 9 }}>●</span>
      <span style={{
        flex: 1, color: colors.text,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {ctx.name}
      </span>
      {ctx.e2e && (
        <span style={{
          fontSize: 8, fontWeight: 700, letterSpacing: '0.06em',
          color: colors.yellow, border: `1px solid ${colors.yellow}55`,
          borderRadius: 4, padding: '0 4px', textTransform: 'uppercase',
        }}>
          e2e
        </span>
      )}
    </a>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 style={{
        fontSize: 11, fontWeight: 600, color: colors.muted,
        textTransform: 'uppercase', letterSpacing: '0.05em',
        marginBottom: 6,
      }}>
        {title}
      </h3>
      {children}
    </div>
  )
}

function Tip({ text, children }: { text: string; children: React.ReactNode }) {
  const [show, setShow] = useState(false)
  return (
    <span
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
      style={{ position: 'relative', cursor: 'help' }}
    >
      {children}
      {show && (
        <span style={{
          position: 'absolute',
          bottom: '100%',
          left: 0,
          marginBottom: 4,
          padding: '4px 8px',
          background: colors.surface2,
          border: `1px solid ${colors.border}`,
          borderRadius: 4,
          fontSize: 11,
          color: colors.text,
          whiteSpace: 'nowrap',
          zIndex: 10,
          pointerEvents: 'none',
        }}>
          {text}
        </span>
      )}
    </span>
  )
}

const linkButtonStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '4px 10px',
  borderRadius: 6,
  background: colors.surface2,
  border: `1px solid ${colors.border}`,
  color: colors.blue,
  fontSize: 12,
  fontWeight: 500,
  textDecoration: 'none',
}
