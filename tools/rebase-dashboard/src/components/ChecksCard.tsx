import { useMemo, useState } from 'react'
import type { RepoData } from '../types'
import {
  checkGroups,
  overallChecksState,
  totalFailing,
  shortE2EJobName,
  isFailureResult,
  type CheckGroup,
  type CheckRow,
} from '../checksModel'
import { relativeAge } from '../relativeAge'
import { colors } from '../styles/theme'

/**
 * Full-width checks strip for the card (modeled on the CVE strip):
 * worst-of-signal at rest — `PR ✗2 · branch ✓ · e2e ✗1` — and a hover
 * popover grouping every failing/pending job across the three CI signals
 * (open rebase PR rollup, branch-tip post-merge rollup, nightly periodic
 * e2e). Renders nothing when the repo has no CI signal at all.
 */
export function ChecksCard({ repo }: { repo: RepoData }) {
  const groups = useMemo(() => checkGroups(repo), [repo])
  const [showDetails, setShowDetails] = useState(false)
  const state = overallChecksState(groups)

  if (state === 'none') return null

  const failing = totalFailing(groups)
  const pendingCount = groups.reduce((n, g) => n + g.pending.length, 0)
  const color = state === 'fail' ? colors.red : state === 'pending' ? colors.yellow : colors.green

  return (
    <div
      onMouseEnter={() => setShowDetails(true)}
      onMouseLeave={() => setShowDetails(false)}
      style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '6px 10px', position: 'relative',
        background: `${color}12`, borderTop: `1px solid ${color}35`,
        fontSize: 10, fontWeight: 600, cursor: 'help',
      }}
    >
      <span style={{ color, fontSize: 11, lineHeight: '16px' }}>
        {state === 'fail' ? '✗' : state === 'pending' ? '…' : '✓'}
      </span>
      <span style={{ display: 'flex', gap: 6, overflow: 'hidden', whiteSpace: 'nowrap' }}>
        {groups.map((g, i) => (
          <span key={g.id} style={{ display: 'flex', gap: 6 }}>
            {i > 0 && <span style={{ color: colors.muted }}>·</span>}
            <Segment group={g} />
          </span>
        ))}
      </span>
      <span style={{
        marginLeft: 'auto',
        color: state === 'fail' ? colors.red : colors.muted,
        fontWeight: state === 'fail' ? 700 : 400,
      }}>
        {state === 'fail' ? `${failing} failing` : state === 'pending' ? `${pendingCount} pending` : 'all green'}
      </span>

      {showDetails && (
        <div style={{
          position: 'absolute', zIndex: 20, left: 0, bottom: 'calc(100% + 6px)', width: 360,
          maxHeight: 420, overflowY: 'auto',
          padding: 10, borderRadius: 8, background: colors.surface2, border: `1px solid ${colors.border}`,
          boxShadow: '0 8px 24px rgba(0,0,0,.45)', color: colors.text,
          fontSize: 11, fontWeight: 400, lineHeight: 1.35, pointerEvents: 'none',
        }}>
          {groups.map(g => (
            <GroupDetails key={g.id} group={g} />
          ))}
        </div>
      )}
    </div>
  )
}

function Segment({ group }: { group: CheckGroup }) {
  const label = group.id === 'pr' ? 'PR' : group.id === 'branch' ? 'branch' : 'e2e'
  const nFail = group.failing.length
  const nPend = group.pending.length
  if (nFail > 0) return <span style={{ color: colors.red }}>{label} ✗{nFail}</span>
  if (nPend > 0) return <span style={{ color: colors.yellow }}>{label} …{nPend}</span>
  return <span style={{ color: colors.green }}>{label} ✓</span>
}

function GroupDetails({ group }: { group: CheckGroup }) {
  const allGreen = group.failing.length === 0 && group.pending.length === 0
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{
        fontSize: 8, fontWeight: 700, color: colors.muted,
        textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 2,
      }}>
        {group.title}
      </div>
      {allGreen ? (
        <div style={{ color: colors.green, fontSize: 11 }}>
          All {group.passing} reported checks passing
        </div>
      ) : (
        <>
          {group.failing.map(row => <Row key={row.name} row={row} color={colors.red} isE2EGroup={group.id === 'e2e'} />)}
          {group.pending.map(row => <Row key={row.name} row={row} color={colors.yellow} isE2EGroup={group.id === 'e2e'} />)}
        </>
      )}
      <div style={{ fontSize: 9, color: colors.muted, marginTop: 2 }}>
        {group.passing}/{group.total} passing
      </div>
    </div>
  )
}

function Row({ row, color, isE2EGroup }: { row: CheckRow; color: string; isE2EGroup: boolean }) {
  const label = isE2EGroup ? shortE2EJobName(row.name) : row.name
  const showE2EChip = row.e2e && !isE2EGroup
  const age = row.started ? relativeAge(row.started) : undefined
  const isFailure = row.kind === 'failing' && row.result && isFailureResult(row.result)

  return (
    <div
      title={row.name}
      style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 0' }}
    >
      <span style={{ color, fontSize: 8 }}>●</span>
      <span style={{
        flex: 1, color: colors.text,
        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
      }}>
        {label}
      </span>
      {showE2EChip && (
        <span style={{
          fontSize: 7, fontWeight: 700, letterSpacing: '0.06em',
          color: colors.yellow, border: `1px solid ${colors.yellow}55`,
          borderRadius: 3, padding: '0 3px', textTransform: 'uppercase',
        }}>
          e2e
        </span>
      )}
      {age && <span style={{ fontSize: 9, color: isFailure ? colors.red : colors.muted }}>{age}</span>}
    </div>
  )
}
