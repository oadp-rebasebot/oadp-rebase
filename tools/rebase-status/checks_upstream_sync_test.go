package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestCheckUpstreamSync(t *testing.T) {
	tests := []struct {
		name       string
		upstream   string
		response   string
		wantStatus Status
	}{
		{"upstream contained", "https://github.com/kubevirt/kubevirt-velero-plugin:release-v0.8", `{"status":"ahead"}`, StatusOK},
		{"upstream has new commits", "https://github.com/kubevirt/kubevirt-velero-plugin:release-v0.8", `{"status":"diverged"}`, StatusFail},
		{"downstream only", "", "", StatusNA},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if tt.upstream == "" {
					t.Errorf("unexpected request: %s", r.URL.Path)
					return
				}
				if r.URL.Path != "/repos/kubevirt/kubevirt-velero-plugin/compare/release-v0.8...migtools:oadp-1.5" {
					t.Errorf("request path = %q", r.URL.Path)
				}
				_, _ = w.Write([]byte(tt.response))
			}))
			defer server.Close()

			client := &GitHubClient{httpClient: server.Client(), baseURL: server.URL, cache: make(map[string][]byte)}
			result := checkUpstreamSync(client, &RepoSpec{
				Org: "migtools", Repo: "kubevirt-velero-plugin", Branch: "oadp-1.5", Upstream: tt.upstream,
			})
			if result.Status != tt.wantStatus {
				t.Errorf("status = %v, want %v", result.Status, tt.wantStatus)
			}
		})
	}
}

// A config may compute its upstream ref at runtime, which the static parser
// cannot evaluate. Wave 1 is always selected, so the check is noise there and
// must not trip the determinacy gate. Waves 2+ select on this check, so they
// must keep warning until the dynamic ref can actually be resolved.
func TestCheckUpstreamSyncDynamicRef(t *testing.T) {
	tests := []struct {
		name       string
		wave       int
		wantStatus Status
	}{
		{"wave 1 is always selected", 1, StatusNA},
		{"wave 2+ must keep the gate closed", 2, StatusWarn},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				t.Errorf("unexpected request: %s", r.URL.Path)
			}))
			defer server.Close()

			client := &GitHubClient{httpClient: server.Client(), baseURL: server.URL, cache: make(map[string][]byte)}
			result := checkUpstreamSync(client, &RepoSpec{
				Org:      "migtools",
				Repo:     "kopia",
				Branch:   "oadp-dev",
				Wave:     tt.wave,
				Upstream: "https://github.com/project-velero/kopia:$UPSTREAM_KOPIA_TAG_BRANCH_FOR_VELERO",
			})
			if result.Status != tt.wantStatus {
				t.Errorf("status = %v, want %v", result.Status, tt.wantStatus)
			}
			if result.Summary != "dynamic" {
				t.Errorf("summary = %q, want %q", result.Summary, "dynamic")
			}
		})
	}
}
