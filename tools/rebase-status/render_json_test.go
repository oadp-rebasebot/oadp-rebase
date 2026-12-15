package main

import (
	"bytes"
	"encoding/json"
	"testing"
	"time"
)

// TestRenderJSON_ValidWithAdversarialStrings pins the JSON contract of
// RenderJSON: it must always produce parseable JSON, even when repo names,
// upstream refs, commit messages and issue messages contain quotes,
// backslashes and control characters. Also checks that the keys the
// dashboard and workflows consume are present.
func TestRenderJSON_ValidWithAdversarialStrings(t *testing.T) {
	started := time.Date(2026, 12, 15, 4, 1, 30, 0, time.UTC)
	statuses := []RepoStatus{
		{
			Spec: RepoSpec{
				Org:      "openshift",
				Repo:     "velero",
				Branch:   "oadp-1.6",
				Wave:     2,
				Upstream: `velero-io/velero:v1.18.4 "quoted"`,
			},
			Checks: map[string]*CheckResult{
				"dep_sync": {Status: StatusFail, Summary: `2 "unsynced"`},
				"open_pr":  {Status: StatusNA, Summary: ""},
			},
			Issues: []Issue{
				{Severity: "error", Repo: "openshift/velero",
					Message: `invalid upstream ref "bogus:bad": expected format org/repo:ref`},
			},
			UpstreamBehindBy: func() *int { b := 4; return &b }(),
			DepSyncs: []DepSync{
				{
					Module:   "github.com/x",
					Org:      "openshift",
					Repo:     `ve"lero`,
					HaveHash: "abc123def456",
					HeadHash: "789abc012def",
					InSync:   false,
					Commits: []CommitInfo{
						{SHA: "abc123", Message: `feat: quoted "message" with \ backslash`},
					},
				},
			},
			GoModDrifts: []GoModDrift{
				{Module: "github.com/y", DownstreamVersion: "v1.0 \"old\"", UpstreamVersion: "v2.0"},
			},
			PRChecks: &PRChecksStatus{
				PR: 42, Total: 2, Passing: 1,
				Failing: []PRCheckContext{{Name: `run-e2e-test (1.36.4, "Basic")`, URL: "https://ci.example.com/job", E2E: true}},
				Pending: []PRCheckContext{},
			},
			BranchChecks: &PRChecksStatus{
				Total: 1, Passing: 1,
				Failing: []PRCheckContext{},
				Pending: []PRCheckContext{},
			},
			BranchE2E: &BranchE2EStatus{
				Total: 1, Passing: 0, Failing: 1,
				Jobs: []BranchE2EJob{
					{Name: "periodic-e2e-\"quoted\"", Result: "FAILURE", Started: started, URL: "https://prow.example.com/view/1"},
				},
			},
		},
	}
	veleroTagAlign := &VeleroTagAlignment{
		VeleroTag:    "v1.18.4",
		VeleroTagSHA: "c253c7fe37d78c9b7e55c68544f7c5b2608712d8",
		AllAligned:   false,
		Repos: []VeleroTagRepo{
			{Org: "openshift", Repo: "velero", PinnedHash: "584cf1148a74", CompareError: `API error: "unexpected" response`},
		},
	}
	cvePRs := []CVEPRInfo{
		{Org: "openshift", Repo: "velero", Number: 42, Title: `fix "quotes" & \backslash`, URL: "https://example.com/pr", Created: time.Now()},
	}

	var buf bytes.Buffer
	RenderJSON(&buf, statuses, veleroTagAlign, cvePRs)

	var parsed map[string]interface{}
	if err := json.Unmarshal(buf.Bytes(), &parsed); err != nil {
		t.Fatalf("invalid JSON: %v\n%s", err, buf.String())
	}

	// Top-level contract
	for _, key := range []string{"repos", "cve_prs", "velero_tag_alignment"} {
		if _, ok := parsed[key]; !ok {
			t.Errorf("missing top-level key %q", key)
		}
	}

	repos, ok := parsed["repos"].([]interface{})
	if !ok || len(repos) != 1 {
		t.Fatalf("repos = %v, want 1-element array", parsed["repos"])
	}
	repo := repos[0].(map[string]interface{})
	for _, key := range []string{"repo", "branch", "wave", "skip", "upstream", "upstream_behind_by", "checks", "dep_syncs", "issues", "gomod_drifts", "pr_checks", "branch_checks", "branch_e2e"} {
		if _, ok := repo[key]; !ok {
			t.Errorf("missing repo key %q", key)
		}
	}
	if got := repo["upstream_behind_by"]; got != float64(4) {
		t.Errorf("upstream_behind_by = %v, want 4", got)
	}
	// Adversarial values must roundtrip exactly
	if got := repo["issues"].([]interface{})[0].(map[string]interface{})["message"]; got != `invalid upstream ref "bogus:bad": expected format org/repo:ref` {
		t.Errorf("issue message roundtrip mismatch: %q", got)
	}
	if got := repo["dep_syncs"].([]interface{})[0].(map[string]interface{})["commits"].([]interface{})[0].(map[string]interface{})["message"]; got != `feat: quoted "message" with \ backslash` {
		t.Errorf("commit message roundtrip mismatch: %q", got)
	}
	if got := repo["pr_checks"].(map[string]interface{})["failing"].([]interface{})[0].(map[string]interface{})["name"]; got != `run-e2e-test (1.36.4, "Basic")` {
		t.Errorf("check name roundtrip mismatch: %q", got)
	}
	if got := repo["branch_e2e"].(map[string]interface{})["jobs"].([]interface{})[0].(map[string]interface{})["name"]; got != `periodic-e2e-"quoted"` {
		t.Errorf("e2e job name roundtrip mismatch: %q", got)
	}
	cvePR := parsed["cve_prs"].([]interface{})[0].(map[string]interface{})
	if got := cvePR["title"]; got != `fix "quotes" & \backslash` {
		t.Errorf("cve title roundtrip mismatch: %q", got)
	}
}

// TestRenderJSON_ShapeWhenEmpty pins the contract for minimal repos:
// the streaming consumers (jq pipelines) rely on these keys existing.
func TestRenderJSON_ShapeWhenEmpty(t *testing.T) {
	statuses := []RepoStatus{
		{
			Spec:   RepoSpec{Org: "migtools", Repo: "restic", Branch: "oadp-1.6", Wave: 1, Skip: true},
			Checks: map[string]*CheckResult{"open_pr": {Status: StatusSkip, Summary: ""}},
		},
	}

	var buf bytes.Buffer
	RenderJSON(&buf, statuses, nil, nil)

	var parsed map[string]interface{}
	if err := json.Unmarshal(buf.Bytes(), &parsed); err != nil {
		t.Fatalf("invalid JSON: %v\n%s", err, buf.String())
	}
	if _, ok := parsed["repos"]; !ok {
		t.Error("missing top-level key \"repos\"")
	}
	if _, ok := parsed["cve_prs"]; !ok {
		t.Error("missing top-level key \"cve_prs\" (empty list expected)")
	}
	repo := parsed["repos"].([]interface{})[0].(map[string]interface{})
	if repo["skip"] != true {
		t.Errorf("skip = %v, want true", repo["skip"])
	}
	if _, ok := repo["pr_checks"]; ok {
		t.Error("pr_checks should be omitted when nil")
	}
	if _, ok := repo["upstream_behind_by"]; ok {
		t.Error("upstream_behind_by should be omitted when nil")
	}
}
