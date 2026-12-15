package main

import (
	"fmt"
	"os"
	"strings"
)

// rollupCheckResult renders the shared fail/warn/ok shape for a classified
// statusCheckRollup. subject identifies the thing being checked ("PR #42",
// "oadp-1.6") for the detail text.
func rollupCheckResult(st *PRChecksStatus, subject string) *CheckResult {
	if len(st.Failing) > 0 {
		summary := fmt.Sprintf("%d failing", len(st.Failing))
		if e2e := e2eFailingCount(st); e2e > 0 {
			summary = fmt.Sprintf("%d e2e failing", e2e)
			if len(st.Failing) > e2e {
				summary = fmt.Sprintf("%d e2e failing (+%d other)", e2e, len(st.Failing)-e2e)
			}
		}
		detail := fmt.Sprintf("%s: failing [%s]", subject, contextNames(st.Failing, 6))
		if len(st.Pending) > 0 {
			detail += fmt.Sprintf("; pending [%s]", contextNames(st.Pending, 4))
		}
		return &CheckResult{StatusFail, summary, detail}
	}
	if len(st.Pending) > 0 {
		return &CheckResult{
			StatusWarn,
			fmt.Sprintf("%d pending", len(st.Pending)),
			fmt.Sprintf("%s: pending [%s]", subject, contextNames(st.Pending, 8)),
		}
	}
	return &CheckResult{StatusOK, fmt.Sprintf("%d passing", st.Passing), fmt.Sprintf("%s: all %d reported checks passing", subject, st.Passing)}
}

// checkBranchCI reports the statusCheckRollup on the branch tip commit —
// the post-merge signal (postsubmit image builds, unit tests, push-triggered
// workflows). Informational only; it does not gate the rebase.
func checkBranchCI(client *GitHubClient, spec *RepoSpec) *CheckResult {
	nodes, total, err := client.fetchBranchCheckNodes(spec.Org, spec.Repo, spec.Branch)
	if err != nil {
		return &CheckResult{StatusWarn, "err", fmt.Sprintf("fetching branch checks: %v", err)}
	}
	if len(nodes) == 0 {
		return &CheckResult{StatusNA, "", "no post-merge checks reported on branch tip"}
	}

	st := classifyPRCheckNodes(nodes, total)

	branchChecksStoreMu.Lock()
	branchChecksStore[spec.FullName()] = st
	branchChecksStoreMu.Unlock()

	return rollupCheckResult(st, spec.Branch)
}

// checkBranchE2E reports the latest prow periodic e2e builds for the branch.
// Unlike the PR rollup this is branch health, not commit state: the answer
// to "is e2e currently red on oadp-1.6?" Informational only.
func checkBranchE2E(client *GitHubClient, spec *RepoSpec) *CheckResult {
	path := fmt.Sprintf("ci-operator/jobs/%s/%s/%s-%s-%s-periodics.yaml",
		spec.Org, spec.Repo, spec.Org, spec.Repo, spec.Branch)
	content, err := client.FileContent("openshift", "release", path, "")
	if err != nil {
		return &CheckResult{StatusWarn, "err", fmt.Sprintf("fetching periodics: %v", err)}
	}
	if content == nil {
		return &CheckResult{StatusNA, "", "no periodic jobs configured for this branch"}
	}
	jobs, err := parsePeriodicE2EJobs(content)
	if err != nil {
		return &CheckResult{StatusWarn, "err", err.Error()}
	}
	if len(jobs) == 0 {
		return &CheckResult{StatusNA, "", "no periodic e2e jobs configured"}
	}

	// Fetch the job history for each periodic e2e job. Failures to read a
	// job's history yield Result=UNKNOWN instead of aborting the check —
	// prow pages occasionally fail independently of the job itself.
	builds := make(map[string][]prowBuild, len(jobs))
	for _, job := range jobs {
		b, err := fetchProwJobHistory(job)
		if err != nil {
			fmt.Fprintf(os.Stderr, "warning: branch_e2e: %v\n", err)
			continue
		}
		builds[job] = b
	}
	st := summarizeE2EJobs(jobs, builds)

	branchE2EStoreMu.Lock()
	branchE2EStore[spec.FullName()] = st
	branchE2EStoreMu.Unlock()

	if st.Failing > 0 {
		var failing []string
		for _, j := range st.Jobs {
			if r := strings.ToUpper(j.Result); r == "FAILURE" || r == "ERROR" {
				failing = append(failing, j.Name)
			}
		}
		return &CheckResult{
			StatusFail,
			fmt.Sprintf("%d/%d failing", st.Failing, st.Total),
			fmt.Sprintf("latest periodic e2e runs failing: %s", strings.Join(failing, ", ")),
		}
	}
	if st.Passing < st.Total {
		return &CheckResult{
			StatusWarn,
			fmt.Sprintf("%d/%d passing", st.Passing, st.Total),
			"some periodic e2e jobs pending or with unreadable history",
		}
	}
	return &CheckResult{StatusOK, fmt.Sprintf("%d/%d passing", st.Passing, st.Total), ""}
}

// summarizeE2EJobs buckets jobs by their latest build result. Pure —
// builds may be missing entries for jobs whose history is unreadable,
// those are reported as UNKNOWN and counted in neither bucket.
func summarizeE2EJobs(jobs []string, builds map[string][]prowBuild) *BranchE2EStatus {
	st := &BranchE2EStatus{Total: len(jobs)}
	for _, job := range jobs {
		j := BranchE2EJob{Name: job, Result: "UNKNOWN"}
		if b, ok := builds[job]; ok && len(b) > 0 {
			j.Result = b[0].Result
			j.Started = parseStarted(b[0].Started)
			j.URL = buildURL(b[0])
		}
		switch strings.ToUpper(j.Result) {
		case "SUCCESS":
			st.Passing++
		case "FAILURE", "ERROR":
			st.Failing++
		}
		st.Jobs = append(st.Jobs, j)
	}
	return st
}
