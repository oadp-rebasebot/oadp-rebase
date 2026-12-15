package main

import "testing"

func TestClassifyPRCheckNodes(t *testing.T) {
	tests := []struct {
		name        string
		nodes       []RawPRCheckNode
		total       int
		wantFailing int
		wantPending int
		wantPassing int
		wantTotal   int
	}{
		{
			name:      "empty rollup uses totalCount",
			nodes:     nil,
			total:     5,
			wantTotal: 5,
		},
		{
			name:      "empty rollup falls back to node count",
			nodes:     nil,
			total:     0,
			wantTotal: 0,
		},
		{
			name: "check run success passes",
			nodes: []RawPRCheckNode{
				{Typename: "CheckRun", Name: "build", Status: "COMPLETED", Conclusion: "SUCCESS", DetailsURL: "https://ci/1"},
			},
			wantPassing: 1,
			wantTotal:   1,
		},
		{
			name: "check run failure fails, e2e flagged",
			nodes: []RawPRCheckNode{
				{Typename: "CheckRun", Name: "ci/prow/5.0-e2e-test-aws", Status: "COMPLETED", Conclusion: "FAILURE", DetailsURL: "https://prow/job/1"},
			},
			wantFailing: 1,
			wantTotal:   1,
		},
		{
			name: "status context failure fails, e2e flagged",
			nodes: []RawPRCheckNode{
				{Typename: "StatusContext", Context: "ci/prow/4.22-e2e-test-cli-aws", State: "failure", TargetURL: "https://prow/job/2"},
			},
			wantFailing: 1,
			wantTotal:   1,
		},
		{
			name: "status context error fails",
			nodes: []RawPRCheckNode{
				{Typename: "StatusContext", Context: "ci/prow/images", State: "error", TargetURL: "https://prow/job/3"},
			},
			wantFailing: 1,
			wantTotal:   1,
		},
		{
			name: "status context pending is pending",
			nodes: []RawPRCheckNode{
				{Typename: "StatusContext", Context: "tide", State: "pending"},
			},
			wantPending: 1,
			wantTotal:   1,
		},
		{
			name: "incomplete check run is pending",
			nodes: []RawPRCheckNode{
				{Typename: "CheckRun", Name: "run-e2e-test (1.36.4, Basic)", Status: "IN_PROGRESS", Conclusion: ""},
			},
			wantPending: 1,
			wantTotal:   1,
		},
		{
			name: "skipped and neutral conclusions are ignored",
			nodes: []RawPRCheckNode{
				{Typename: "CheckRun", Name: "triage", Status: "COMPLETED", Conclusion: "SKIPPED"},
				{Typename: "CheckRun", Name: "lint", Status: "COMPLETED", Conclusion: "NEUTRAL"},
				{Typename: "CheckRun", Name: "build", Status: "COMPLETED", Conclusion: "SUCCESS"},
			},
			wantPassing: 1,
			wantTotal:   3,
		},
		{
			name: "unknown completed conclusion is pending",
			nodes: []RawPRCheckNode{
				{Typename: "CheckRun", Name: "mystery", Status: "COMPLETED", Conclusion: "SOMETHING_NEW"},
			},
			wantPending: 1,
			wantTotal:   1,
		},
		{
			name: "mixed rollup buckets correctly",
			nodes: []RawPRCheckNode{
				{Typename: "CheckRun", Name: "build", Status: "COMPLETED", Conclusion: "SUCCESS"},
				{Typename: "CheckRun", Name: "run-e2e-test (1.36.4, Basic)", Status: "COMPLETED", Conclusion: "FAILURE", DetailsURL: "https://gha/run/9"},
				{Typename: "StatusContext", Context: "ci/prow/5.0-e2e-test-aws", State: "pending"},
				{Typename: "StatusContext", Context: "tide", State: "success"},
			},
			wantPassing: 2,
			wantFailing: 1,
			wantPending: 1,
			wantTotal:   4,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			st := classifyPRCheckNodes(tt.nodes, tt.total)
			if len(st.Failing) != tt.wantFailing {
				t.Errorf("failing = %d, want %d", len(st.Failing), tt.wantFailing)
			}
			if len(st.Pending) != tt.wantPending {
				t.Errorf("pending = %d, want %d", len(st.Pending), tt.wantPending)
			}
			if st.Passing != tt.wantPassing {
				t.Errorf("passing = %d, want %d", st.Passing, tt.wantPassing)
			}
			if st.Total != tt.wantTotal {
				t.Errorf("total = %d, want %d", st.Total, tt.wantTotal)
			}
		})
	}
}

func TestClassifyPRCheckNodes_E2EFlags(t *testing.T) {
	nodes := []RawPRCheckNode{
		{Typename: "CheckRun", Name: "run-e2e-test (1.37.0, Basic)", Status: "COMPLETED", Conclusion: "FAILURE", DetailsURL: "https://gha/run/1"},
		{Typename: "StatusContext", Context: "ci/prow/5.0-e2e-test-aws", State: "failure", TargetURL: "https://prow/job/1"},
		{Typename: "StatusContext", Context: "ci/prow/unit-test", State: "failure", TargetURL: "https://prow/job/2"},
	}
	st := classifyPRCheckNodes(nodes, 3)
	if got := e2eFailingCount(st); got != 2 {
		t.Errorf("e2eFailingCount = %d, want 2", got)
	}
	for _, f := range st.Failing {
		wantE2E := f.Name != "ci/prow/unit-test"
		if f.E2E != wantE2E {
			t.Errorf("context %q: e2e = %v, want %v", f.Name, f.E2E, wantE2E)
		}
	}
}

func TestContextNames(t *testing.T) {
	ctxs := []PRCheckContext{
		{Name: "a"}, {Name: "b"}, {Name: "c"}, {Name: "d"},
	}
	if got := contextNames(ctxs, 2); got != "a, b, +2 more" {
		t.Errorf("contextNames truncate = %q, want %q", got, "a, b, +2 more")
	}
	if got := contextNames(ctxs, 10); got != "a, b, c, d" {
		t.Errorf("contextNames full = %q, want %q", got, "a, b, c, d")
	}
}
