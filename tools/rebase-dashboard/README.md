# Rebase Dashboard

A React-based status dashboard for tracking OADP rebase progress across all downstream repositories. Deployed to GitHub Pages alongside the existing [Dependency Graph](../rebase-dag/).

**Live:** https://oadp-rebasebot.github.io/oadp-rebase/rebase-dashboard/

Open a specific release directly with the `branch` query parameter, for example: https://oadp-rebasebot.github.io/oadp-rebase/rebase-dashboard/?branch=oadp-1.5

## Stack

| Layer | Technology | Why |
|-------|-----------|-----|
| Framework | [React 19](https://react.dev/) | Component model for rich interactive cards |
| Build | [Vite 6](https://vite.dev/) | Fast dev server + optimized static build |
| Language | TypeScript 5.8 | Type safety across data layer and components |
| Tests | [Vitest](https://vitest.dev/) | Vite-native test runner, same config |
| Confetti | [canvas-confetti](https://github.com/catdad/canvas-confetti) | Celebration when all repos are synced |

No graph library — the layout is a simple CSS column grid grouped by wave, with SVG connector lines drawn on hover. This replaced an earlier React Flow + dagre approach that was too visually cluttered for a hub-and-spoke dependency structure.

## Data

The dashboard and Dependency Graph consume the same JSON snapshots from the
[`dashboard-data`](https://github.com/oadp-rebasebot/oadp-rebase/tree/dashboard-data)
branch:

- `metadata.json` — branch list and generation timestamp
- `dag-{branch}.json` — per-branch array of repo status objects with checks, dep syncs, CVE PRs, `pr_checks` (check rollup on the open rebase PR's head), `branch_checks` (rollup on the branch tip — post-merge signal), and `branch_e2e` (latest prow periodic e2e builds for the branch)

The [publish-dashboard-data workflow](../../.github/workflows/publish-dashboard-data.yaml)
generates these files after Auto Rebase/CVE Scan completion and hourly on
weekdays. The dashboard polls metadata every 15 seconds and fetches a new
branch snapshot when its revision changes.

## Development

```bash
cd tools/rebase-dashboard

# Install dependencies
npm install

# Generate local test data (requires rebase-status binary)
cd ../rebase-status && go build -o /tmp/rebase-status .
cd ../rebase-dashboard
for branch in oadp-1.3 oadp-1.4 oadp-1.5 oadp-1.6; do
  /tmp/rebase-status --json "$branch" 2>/dev/null | \
    python3 -c "import json,sys; d=json.load(sys.stdin); print(json.dumps({'repos':d.get('repos',[]),'cve_prs':d.get('cve_prs',[])},indent=2))" \
    > "public/dag-${branch}.json"
done
cat > public/metadata.json << 'EOF'
{"branches":["oadp-1.6","oadp-1.5","oadp-1.4","oadp-1.3"],"generated_at":"2026-01-01T00:00:00Z","default_branch":"oadp-1.6"}
EOF

# Start dev server using the local JSON files in public/
VITE_DASHBOARD_DATA_URL=http://localhost:5173 npm run dev

# Run tests
npm test

# Production build
npm run build    # outputs to dist/
```

## Project structure

```text
src/
  main.tsx              Entry point
  App.tsx               Top-level layout: header, summary bar, canvas, legend
  types.ts              TypeScript interfaces matching the JSON data contract
  dag-data.ts           Status classification and data transformation (shared with DAG page logic)
  dag-data.test.ts      Tests for dag-data.ts
  checksModel.ts        Model for the card checks strip: groups the three CI signals
                        (rebase PR rollup, branch-tip rollup, nightly periodic e2e)
  checksModel.test.ts   Tests for checksModel.ts
  layout.ts             Dependency depth computation and relationship queries
  layout.test.ts        Tests for layout.ts (11 tests)
  hooks/
    useDAGData.ts       Fetch metadata + branch JSON, manage loading state
    useConnectorLines.ts  Hover-highlight + SVG connector line computation
  components/
    Header.tsx          Title, branch selector, "Run rebase" link, help modal
    SummaryBar.tsx      Synced/in-progress/outdated counts, progress bar, confetti
    DAGCanvas.tsx       Column layout with hover connector lines
    RepoCard.tsx        Repo card: upstream strip, org/PR/Deps/CVE badges, dep markers
    ChecksCard.tsx      Full-width checks strip: worst-of-signal + hover popover
    DetailPanel.tsx     Slide-out panel with full check table, deps, drifts, links
    Legend.tsx          Bottom status legend
  styles/
    theme.ts            Color tokens (GitHub dark palette)
    global.css          Root styles
```

## Deployment

The [Deploy Pages workflow](../../.github/workflows/prow-audit-pages.yaml)
builds and deploys the dashboard when page source files change:

1. `actions/setup-node` + `npm ci` + `npm run build` → produces `dist/`
2. `assemble-pages.sh` copies `dist/*` to `_site/rebase-dashboard/`
3. `actions/deploy-pages` publishes `_site/` to GitHub Pages

The [publish-dashboard-data workflow](../../.github/workflows/publish-dashboard-data.yaml)
updates status JSON independently and does not deploy GitHub Pages.
