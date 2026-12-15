package main

import (
	"strings"
	"testing"
	"time"
)

func TestParsePeriodicE2EJobs(t *testing.T) {
	yamlDoc := `
periodics:
- agent: kubernetes
  name: periodic-ci-openshift-oadp-operator-oadp-1.6-4.22-e2e-test-aws-periodic
  cron: 0 4 * * *
- agent: kubernetes
  name: periodic-ci-openshift-oadp-operator-oadp-1.6-unit-test-periodic
  cron: 0 4 * * *
- agent: kubernetes
  name: periodic-ci-openshift-oadp-operator-oadp-1.6-4.23-virt-kdm-e2e-test-aws-periodic
  cron: 0 4 * * *
- agent: kubernetes
  name: periodic-ci-openshift-oadp-operator-oadp-1.6-4.22-tls-pqc-readiness-periodic
  cron: 0 4 * * *
`
	jobs, err := parsePeriodicE2EJobs([]byte(yamlDoc))
	if err != nil {
		t.Fatal(err)
	}
	if len(jobs) != 2 {
		t.Fatalf("got %d jobs, want 2: %v", len(jobs), jobs)
	}
	for _, j := range jobs {
		if !strings.Contains(j, "e2e") {
			t.Errorf("non-e2e job selected: %s", j)
		}
	}
}

func TestParsePeriodicE2EJobs_InvalidYAML(t *testing.T) {
	if _, err := parsePeriodicE2EJobs([]byte("periodics: [not: valid: yaml: {")); err == nil {
		t.Fatal("expected error for invalid YAML")
	}
}

func TestParsePeriodicE2EJobs_Empty(t *testing.T) {
	jobs, err := parsePeriodicE2EJobs([]byte("periodics: []\n"))
	if err != nil {
		t.Fatal(err)
	}
	if len(jobs) != 0 {
		t.Fatalf("got %v, want empty", jobs)
	}
}

func TestFetchProwJobHistoryParsing(t *testing.T) {
	// Mirrors the real job-history page shape (single-line allBuilds array).
	page := `<html><script type="text/javascript">
  var allBuilds = [{"SpyglassLink":"/view/gs/test-platform-results/logs/job/123","ID":"123","Started":"2026-12-15T04:01:30Z","Duration":9730000000000,"Result":"SUCCESS","Refs":null},{"SpyglassLink":"/view/gs/test-platform-results/logs/job/122","ID":"122","Started":"2026-12-14T04:01:50Z","Duration":8507000000000,"Result":"FAILURE","Refs":null}];
</script></html>`
	m := allBuildsRe.FindStringSubmatch(page)
	if m == nil {
		t.Fatal("allBuildsRe did not match fixture page")
	}
	jobsJSON := m[1]
	if !strings.Contains(jobsJSON, "SUCCESS") {
		t.Fatalf("extracted payload missing builds: %s", jobsJSON)
	}
}

func TestSummarizeE2EJobs(t *testing.T) {
	jobs := []string{"job-a", "job-b", "job-c", "job-d"}
	builds := map[string][]prowBuild{
		"job-a": {{SpyglassLink: "/view/gs/x/1", ID: "1", Started: "2026-12-15T04:01:30Z", Result: "SUCCESS"}},
		"job-b": {{SpyglassLink: "/view/gs/x/2", ID: "2", Started: "2026-12-15T03:00:00Z", Result: "FAILURE"}},
		// job-c: history unreadable -> UNKNOWN, counted nowhere
	}
	st := summarizeE2EJobs(jobs, builds)

	if st.Total != 4 {
		t.Errorf("total = %d, want 4", st.Total)
	}
	if st.Passing != 1 {
		t.Errorf("passing = %d, want 1", st.Passing)
	}
	if st.Failing != 1 {
		t.Errorf("failing = %d, want 1", st.Failing)
	}
	if len(st.Jobs) != 4 {
		t.Fatalf("jobs = %d, want 4", len(st.Jobs))
	}
	// Spot-check the parsed entries
	byName := map[string]BranchE2EJob{}
	for _, j := range st.Jobs {
		byName[j.Name] = j
	}
	if got := byName["job-a"].URL; got != "https://prow.ci.openshift.org/view/gs/x/1" {
		t.Errorf("job-a url = %q", got)
	}
	if got := byName["job-a"].Started.UTC().Format(time.RFC3339); got != "2026-12-15T04:01:30Z" {
		t.Errorf("job-a started = %q", got)
	}
	if got := byName["job-c"].Result; got != "UNKNOWN" {
		t.Errorf("job-c result = %q, want UNKNOWN", got)
	}
	if got := byName["job-c"].URL; got != "" {
		t.Errorf("job-c url = %q, want empty", got)
	}
}

func TestSummarizeE2EJobs_AllGreen(t *testing.T) {
	jobs := []string{"job-a"}
	builds := map[string][]prowBuild{
		"job-a": {{SpyglassLink: "/view/x", ID: "1", Started: "2026-12-15T04:01:30Z", Result: "SUCCESS"}},
	}
	st := summarizeE2EJobs(jobs, builds)
	if st.Failing != 0 || st.Passing != 1 {
		t.Errorf("failing=%d passing=%d, want 0/1", st.Failing, st.Passing)
	}
}
