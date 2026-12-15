import { useState, forwardRef } from 'react'
import type { RepoData, CveRepoSummary, CvePR } from '../types'
import { classifyStatus, deriveLabel, deriveOrg, isPlugin, parseUpstream } from '../dag-data'
import { colors, statusColors, orgColors } from '../styles/theme'
import { ChecksCard } from './ChecksCard'
import { relativeAge } from '../relativeAge'

export const RepoCard = forwardRef<HTMLDivElement, {
  repo: RepoData
  repoSet: Set<string>
  cvePRs: CvePR[]
  dimmed: boolean
  onClick: () => void
  onHover: (id: string | null) => void
}>(({ repo, repoSet, cvePRs, dimmed, onClick, onHover }, ref) => {
  const status = classifyStatus(repo)
  const sc = statusColors[status]
  const label = deriveLabel(repo.repo)
  const org = deriveOrg(repo.repo)
  const plugin = isPlugin(repo.repo)
  const checks = repo.checks ?? {}

  const prCheck = checks.open_pr
  const prNum = prCheck?.summary?.replace('#', '')
  const prHref = prNum ? `https://github.com/${repo.repo}/pull/${prNum}` : undefined

  const depSummary = checks.dep_sync?.summary ?? ''
  const depStatus = checks.dep_sync?.status ?? 'na'

  const repoCvePRs = cvePRs.filter(p => `${p.org}/${p.repo}` === repo.repo)
  const internalDeps = (repo.dep_syncs ?? []).filter(d => repoSet.has(`${d.org}/${d.repo}`))

  const configOrg = repo.repo.replace('/', '_').replace(/-/g, '_')
  const configFile = `${configOrg}_${repo.branch}.env.sh`
  const configHref = `https://github.com/oadp-rebasebot/oadp-rebase/blob/oadp-dev/rebase-configs/${configFile}`

  return (
    <div
      ref={ref}
      onClick={onClick}
      onMouseEnter={() => onHover(repo.repo)}
      onMouseLeave={() => onHover(null)}
      style={{
        background: `linear-gradient(135deg, ${sc.bg}30, ${sc.bg}10)`,
        border: `1px solid ${sc.border}50`,
        borderRadius: 10,
        overflow: 'visible',
        cursor: 'pointer',
        opacity: dimmed ? 0.15 : 1,
        transition: 'opacity 0.15s ease',
        boxShadow: `inset 0 1px 0 ${sc.border}20`,
      }}
    >

      <UpstreamStrip upstream={repo.upstream} behindBy={repo.upstream_behind_by} />
      <div style={{ padding: '8px 10px 7px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 5 }}>
          <span style={{ fontWeight: 600, fontSize: 13, color: colors.text }}>{label}</span>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 3 }}>
            <span style={{
              fontSize: 9, fontWeight: 600, padding: '1px 6px', borderRadius: 10,
              background: `${orgColors[org] ?? colors.muted}20`,
              color: orgColors[org] ?? colors.muted,
              textTransform: 'uppercase',
            }}>
              {org}
            </span>
            {plugin && (
              <span style={{
                fontSize: 9, fontWeight: 600, padding: '1px 6px', borderRadius: 10,
                background: `${colors.cyan}20`,
                color: colors.cyan,
                textTransform: 'uppercase',
              }}>
                plugin
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginBottom: 5 }}>
          {prCheck?.status === 'ok' && prHref && (
            <Badge color={colors.blue} href={prHref}>PR #{prNum}</Badge>
          )}
          {depSummary && (
            <Badge color={depStatus === 'ok' ? colors.green : depStatus === 'fail' ? colors.yellow : colors.muted}>
              Deps {depSummary}
            </Badge>
          )}
          {repoCvePRs.length > 0 && (
            <Badge color={colors.red} href={repoCvePRs[0].url}>CVE #{repoCvePRs[0].number}</Badge>
          )}
        </div>

        {internalDeps.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px 8px', marginBottom: 5 }}>
            {internalDeps.map(d => {
              const commitCount = d.commits?.length ?? 0
              return (
                <span key={`${d.org}/${d.repo}`} style={{
                  fontSize: 10, lineHeight: '16px',
                  color: d.in_sync ? colors.green : colors.yellow,
                }}>
                  {d.in_sync ? '✓' : '✗'}{' '}
                  <span style={{ color: colors.muted }}>{d.repo}</span>
                  {!d.in_sync && commitCount > 0 && (
                    <span style={{ color: colors.yellow, fontWeight: 600 }}> ({commitCount})</span>
                  )}
                </span>
              )
            })}
          </div>
        )}

      </div>
      <ChecksCard repo={repo} />
      {repo.cves && <CveCard cves={repo.cves} />}
    </div>
  )
})

RepoCard.displayName = 'RepoCard'

/**
 * Upper strip that tells upstream-rebased cards and hooks-only cards apart at a
 * glance. Upstream strips are blue links to the upstream repo/ref, with how
 * many upstream commits the downstream branch is missing (or "synced").
 * Hooks-only strips are dashed amber and say there is no upstream source.
 */
function UpstreamStrip({ upstream, behindBy }: { upstream?: string; behindBy?: number }) {
  const parsed = parseUpstream(upstream)
  const base: React.CSSProperties = {
    display: 'flex', alignItems: 'center', gap: 6,
    padding: '3px 10px', borderTopLeftRadius: 9, borderTopRightRadius: 9,
    borderBottom: `1px solid ${colors.border}`,
    fontSize: 9, lineHeight: '16px', whiteSpace: 'nowrap', overflow: 'hidden',
  }

  if (!parsed) {
    return (
      <div
        title="Hooks-only rebase — no upstream source; hooks run against the downstream branch"
        style={{ ...base, background: `${colors.yellow}0d`, borderBottom: `1px dashed ${colors.yellow}50` }}
      >
        <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.08em', color: colors.yellow, textTransform: 'uppercase' }}>
          Hooks-only
        </span>
        <span style={{ color: colors.muted }}>no upstream source</span>
      </div>
    )
  }

  return (
    <a
      href={parsed.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={e => e.stopPropagation()}
      title={`Rebases onto ${parsed.orgRepo}${parsed.ref ? ` @ ${parsed.ref}` : ''}`}
      style={{ ...base, background: `${colors.blue}0f`, color: colors.blue, textDecoration: 'none' }}
    >
      <span style={{ fontSize: 8, fontWeight: 700, letterSpacing: '0.08em', color: colors.muted, textTransform: 'uppercase' }}>
        Upstream
      </span>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {parsed.orgRepo}
        {parsed.ref && <span style={{ color: colors.text }}> @ {parsed.ref}</span>}
      </span>
      {behindBy !== undefined && (
        <span
          title={behindBy === 0
            ? 'Downstream branch contains all commits from the upstream ref'
            : `${behindBy} commit(s) in ${parsed.orgRepo}${parsed.ref ? ` @ ${parsed.ref}` : ''} not yet in this branch — rebase needed`}
          style={{
            marginLeft: 'auto', paddingLeft: 8, flexShrink: 0,
            fontWeight: 700, fontSize: 9,
            color: behindBy === 0 ? colors.green : colors.yellow,
          }}
        >
          {behindBy === 0 ? 'synced' : `${behindBy} behind`}
        </span>
      )}
    </a>
  )
}

function CveCard({ cves }: { cves: CveRepoSummary }) {
  const [showFindings, setShowFindings] = useState(false)
  const age = cves.scanned_at ? relativeAge(cves.scanned_at) : null

  return (
    <div
      onMouseEnter={() => setShowFindings(true)}
      onMouseLeave={() => setShowFindings(false)}
      style={{
        display: 'flex', gap: 8, padding: '6px 10px', position: 'relative',
        background: `${colors.red}12`, borderTop: `1px solid ${colors.red}35`,
        fontSize: 10, fontWeight: 600, cursor: 'help',
      }}
    >
      <span style={{ color: colors.red }}>{cves.critical} critical</span>
      <span style={{ color: colors.yellow }}>{cves.high} high</span>
      <span style={{ color: colors.blue }}>{cves.fixable} fixable</span>
      {age && <span style={{ marginLeft: 'auto', color: colors.muted, fontWeight: 400 }}>{age}</span>}
      {showFindings && (
        <div style={{
          position: 'absolute', zIndex: 20, left: 0, bottom: 'calc(100% + 6px)', width: 300,
          padding: 10, borderRadius: 8, background: colors.surface2, border: `1px solid ${colors.border}`,
          boxShadow: '0 8px 24px rgba(0,0,0,.45)', color: colors.text, fontSize: 11, fontWeight: 400,
          lineHeight: 1.35, pointerEvents: 'none',
        }}>
          {cves.findings.map(finding => (
            <div key={`${finding.id}-${finding.package}`} style={{ marginTop: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ color: finding.severity === 'CRITICAL' ? colors.red : colors.yellow }}>{finding.id}</strong>
                <span style={{ color: colors.muted }}>{finding.severity}</span>
              </div>
              <div>{finding.package}</div>
              <div style={{ color: colors.muted }}>
                {finding.installed_version}{' -> '}
                {finding.fixed_version ? finding.fixed_version : <strong style={{ color: colors.yellow }}>no fix available</strong>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Badge({ color, href, children }: { color: string; href?: string; children: React.ReactNode }) {
  const style: React.CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 3,
    padding: '1px 6px', borderRadius: 4,
    background: `${color}18`, fontSize: 10, lineHeight: '16px',
    color, fontWeight: 600, whiteSpace: 'nowrap', textDecoration: 'none',
  }
  if (href) {
    return <a href={href} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={style}>{children}</a>
  }
  return <span style={style}>{children}</span>
}

