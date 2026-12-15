import { useMemo, useState } from 'react'
import type { RepoData, CvePR } from '../types'
import { isPlugin } from '../dag-data'
import { colors } from '../styles/theme'
import { DetailPanel } from './DetailPanel'
import { RepoCard } from './RepoCard'
import { useConnectorLines } from '../hooks/useConnectorLines'

interface DAGCanvasProps {
  repos: RepoData[]
  cvePRs: CvePR[]
}

export function DAGCanvas({ repos, cvePRs }: DAGCanvasProps) {
  const [selectedRepo, setSelectedRepo] = useState<RepoData | null>(null)
  const { containerRef, hoveredRepo, handleHover, setCardRef, highlighted, lines, repoSet } =
    useConnectorLines(repos)

  const columns = useMemo(() => {
    const waves = [...new Set(repos.map(r => r.wave))].sort((a, b) => a - b)
    return waves.map(w => {
      const waveRepos = repos.filter(r => r.wave === w)
      const plugins = waveRepos.filter(r => isPlugin(r.repo)).sort((a, b) => a.repo.localeCompare(b.repo))
      const others = waveRepos.filter(r => !isPlugin(r.repo)).sort((a, b) => a.repo.localeCompare(b.repo))
      return { wave: w, plugins, others }
    })
  }, [repos])

  return (
    <div ref={containerRef} style={{ flex: 1, overflow: 'auto', padding: '24px 32px', position: 'relative' }}>
      <svg style={{
        position: 'absolute', top: 0, left: 0,
        width: '100%', height: '100%',
        pointerEvents: 'none', zIndex: 1,
      }}>
        {lines.map((line, i) => {
          const [x1, y1] = line.fromId.split(',').map(Number)
          const [x2, y2] = line.toId.split(',').map(Number)
          const midX = (x1 + x2) / 2
          return (
            <g key={i}>
              <path
                d={`M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`}
                fill="none"
                stroke={line.inSync ? colors.green : colors.yellow}
                strokeWidth={line.inSync ? 1.5 : 2.5}
                opacity={line.inSync ? 0.6 : 0.9}
                strokeDasharray={line.inSync ? undefined : '6 4'}
              />
              <polygon
                points={`${x2},${y2} ${x2 - 8},${y2 - 4} ${x2 - 8},${y2 + 4}`}
                fill={line.inSync ? colors.green : colors.yellow}
                opacity={line.inSync ? 0.6 : 0.9}
              />
            </g>
          )
        })}
      </svg>

      <div style={{ display: 'flex', gap: 28, minWidth: 'min-content', position: 'relative', zIndex: 2 }}>
        {columns.map(col => (
          <div key={col.wave} style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 260 }}>
            <div style={{
              fontSize: 11, fontWeight: 600, color: colors.muted,
              textTransform: 'uppercase', letterSpacing: '0.05em',
              padding: '0 2px 4px',
              borderBottom: `1px solid ${colors.border}`,
            }}>
              Wave {col.wave}
            </div>
            {col.others.map(repo => (
              <RepoCard
                key={repo.repo}
                ref={el => setCardRef(repo.repo, el)}
                repo={repo}
                repoSet={repoSet}
                cvePRs={cvePRs}
                dimmed={hoveredRepo !== null && !highlighted.has(repo.repo)}
                onClick={() => setSelectedRepo(repo)}
                onHover={handleHover}
              />
            ))}
            {col.plugins.length > 0 && (
              <>
                <div style={{
                  fontSize: 10, fontWeight: 600, color: colors.cyan,
                  textTransform: 'uppercase', letterSpacing: '0.06em',
                  padding: '4px 2px 2px',
                  borderTop: `1px solid ${colors.border}`,
                  display: 'flex', alignItems: 'center', gap: 6,
                }}>
                  <span style={{
                    display: 'inline-block', width: 6, height: 6,
                    borderRadius: '50%', background: colors.cyan, opacity: 0.6,
                  }} />
                  Plugins
                </div>
                {col.plugins.map(repo => (
                  <RepoCard
                    key={repo.repo}
                    ref={el => setCardRef(repo.repo, el)}
                    repo={repo}
                    repoSet={repoSet}
                    cvePRs={cvePRs}
                    dimmed={hoveredRepo !== null && !highlighted.has(repo.repo)}
                    onClick={() => setSelectedRepo(repo)}
                    onHover={handleHover}
                  />
                ))}
              </>
            )}
          </div>
        ))}
      </div>

      {selectedRepo && (
        <DetailPanel repo={selectedRepo} onClose={() => setSelectedRepo(null)} />
      )}
    </div>
  )
}
