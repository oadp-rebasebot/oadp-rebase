package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// Prow's public job-history pages embed the build list as a JS global:
//
//	var allBuilds = [{"SpyglassLink":"...","ID":"...","Started":"...","Duration":...,"Result":"SUCCESS","Refs":...}, ...];
var allBuildsRe = regexp.MustCompile(`(?s)var allBuilds = (\[.*?\]);`)

const prowJobHistoryURL = "https://prow.ci.openshift.org/job-history/gs/origin-ci-test/logs/"
const prowViewBaseURL = "https://prow.ci.openshift.org"

var prowHTTPClient = &http.Client{Timeout: 30 * time.Second}

type prowBuild struct {
	SpyglassLink string `json:"SpyglassLink"`
	ID           string `json:"ID"`
	Started      string `json:"Started"`
	Result       string `json:"Result"`
}

// fetchProwJobHistory scrapes the newest builds for a job from the public
// job-history page. Returns nil when the page has no build history.
func fetchProwJobHistory(job string) ([]prowBuild, error) {
	req, err := http.NewRequest("GET", prowJobHistoryURL+job, nil)
	if err != nil {
		return nil, err
	}
	resp, err := prowHTTPClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("job-history for %s returned %d", job, resp.StatusCode)
	}
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	m := allBuildsRe.FindSubmatch(body)
	if m == nil {
		return nil, fmt.Errorf("job-history for %s: allBuilds not found (page layout changed?)", job)
	}
	var builds []prowBuild
	if err := json.Unmarshal(m[1], &builds); err != nil {
		return nil, fmt.Errorf("job-history for %s: parsing builds: %w", job, err)
	}
	return builds, nil
}

// parseStarted parses prow's "2026-12-15T04:01:30Z" timestamps.
func parseStarted(s string) time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return time.Time{}
	}
	return t
}

func buildURL(b prowBuild) string {
	if strings.HasPrefix(b.SpyglassLink, "http") {
		return b.SpyglassLink
	}
	return prowViewBaseURL + b.SpyglassLink
}

// parsePeriodicE2EJobs extracts the names of e2e jobs from a ci-operator
// periodics YAML (e.g. openshift-oadp-operator-oadp-1.6-periodics.yaml).
func parsePeriodicE2EJobs(yamlBytes []byte) ([]string, error) {
	var doc struct {
		Periodics []struct {
			Name string `yaml:"name"`
		} `yaml:"periodics"`
	}
	if err := yaml.Unmarshal(yamlBytes, &doc); err != nil {
		return nil, fmt.Errorf("parsing periodics YAML: %w", err)
	}
	var jobs []string
	for _, job := range doc.Periodics {
		if job.Name == "" {
			continue
		}
		if e2eNameRe.MatchString(job.Name) {
			jobs = append(jobs, job.Name)
		}
	}
	return jobs, nil
}
