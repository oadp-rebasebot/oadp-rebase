package main

import (
	"fmt"
	"regexp"
	"strings"
)

// e2eNameRe matches check/context names that represent end-to-end tests:
// prow jobs like "ci/prow/5.0-e2e-test-aws" and GitHub Actions matrix jobs
// like "run-e2e-test (1.36.4, ...)".
var e2eNameRe = regexp.MustCompile(`(?i)e2e`)

// failingCheckRunConclusions are CheckRun conclusions that mean the job failed.
var failingCheckRunConclusions = map[string]bool{
	"FAILURE":         true,
	"TIMED_OUT":       true,
	"CANCELLED":       true,
	"ACTION_REQUIRED": true,
	"STARTUP_FAILURE": true,
}

// ignoredCheckRunConclusions are neutral outcomes that count as neither
// passing nor failing (matrix builds that were skipped, etc.).
var ignoredCheckRunConclusions = map[string]bool{
	"SKIPPED": true,
	"NEUTRAL": true,
	"STALE":   true,
}

// classifyPRCheckNodes buckets the statusCheckRollup contexts into
// failing/pending/passing. Ignored contexts are counted nowhere so a
// skipped matrix job does not read as "passing CI". Unknown completed
// conclusions land in pending so they get human eyes.
// total is the API-reported totalCount (may exceed len(nodes) when the
// rollup truncates); it is only used for reporting.
func classifyPRCheckNodes(nodes []RawPRCheckNode, total int) *PRChecksStatus {
	st := &PRChecksStatus{Total: total}
	if st.Total == 0 {
		st.Total = len(nodes)
	}

	for _, n := range nodes {
		var name, url string
		var failing, pending, ignore bool
		switch n.Typename {
		case "CheckRun":
			name, url = n.Name, n.DetailsURL
			switch strings.ToUpper(n.Status) {
			case "COMPLETED":
				conclusion := strings.ToUpper(n.Conclusion)
				switch {
				case conclusion == "SUCCESS":
					// passing
				case ignoredCheckRunConclusions[conclusion]:
					ignore = true
				case failingCheckRunConclusions[conclusion]:
					failing = true
				default:
					pending = true // unknown conclusion — needs a human look
				}
			default:
				pending = true
			}
		case "StatusContext":
			name, url = n.Context, n.TargetURL
			switch strings.ToLower(n.State) {
			case "success":
				// passing
			case "failure", "error":
				failing = true
			default:
				pending = true
			}
		default:
			// Unknown node type in the rollup union — ignore it.
			continue
		}

		ctx := PRCheckContext{Name: name, URL: url, E2E: e2eNameRe.MatchString(name)}
		switch {
		case failing:
			st.Failing = append(st.Failing, ctx)
		case pending:
			st.Pending = append(st.Pending, ctx)
		case ignore:
			// counted nowhere
		default:
			st.Passing++
		}
	}
	return st
}

func e2eFailingCount(st *PRChecksStatus) int {
	n := 0
	for _, f := range st.Failing {
		if f.E2E {
			n++
		}
	}
	return n
}

// contextNames renders "a, b, c" for the first max names, appending ", +N more".
func contextNames(ctxs []PRCheckContext, max int) string {
	names := make([]string, 0, max+1)
	for i, ctx := range ctxs {
		if i >= max {
			names = append(names, fmt.Sprintf("+%d more", len(ctxs)-max))
			break
		}
		names = append(names, ctx.Name)
	}
	return strings.Join(names, ", ")
}

// checkPRCI reports the statusCheckRollup of the open rebase PR's head
// commit. Informational only — it does not gate the rebase, it surfaces
// failing/pending CI (especially e2e) so reviewers know before merging.
func checkPRCI(client *GitHubClient, spec *RepoSpec) *CheckResult {
	openPRStoreMu.Lock()
	pr := openPRStore[spec.FullName()]
	openPRStoreMu.Unlock()
	if pr == nil {
		return &CheckResult{StatusNA, "", "no open rebase PR"}
	}

	nodes, total, err := client.fetchPRCheckNodes(spec.Org, spec.Repo, pr.Number)
	if err != nil {
		return &CheckResult{StatusWarn, "err", fmt.Sprintf("fetching PR checks: %v", err)}
	}
	if len(nodes) == 0 {
		return &CheckResult{StatusNA, "", "no checks reported on PR head"}
	}

	st := classifyPRCheckNodes(nodes, total)
	st.PR = pr.Number

	prChecksStoreMu.Lock()
	prChecksStore[spec.FullName()] = st
	prChecksStoreMu.Unlock()

	return rollupCheckResult(st, fmt.Sprintf("PR #%d", pr.Number))
}
