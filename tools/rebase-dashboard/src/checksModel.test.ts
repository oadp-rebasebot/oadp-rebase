import { describe, it, expect } from 'vitest'
import {
  checkGroups,
  overallChecksState,
  totalFailing,
  isFailureResult,
  shortE2EJobName,
} from './checksModel'
import type { BranchE2E, ChecksStatus, PRChecks } from './types'

const prChecks = (partial: Partial<PRChecks> = {}): PRChecks => ({
  pr: 42, total: 10, passing: 10, failing: [], pending: [], ...partial,
})

const branchChecks = (partial: Partial<ChecksStatus> = {}): ChecksStatus => ({
  total: 2, passing: 2, failing: [], pending: [], ...partial,
})

const branchE2E = (partial: Partial<BranchE2E> = {}): BranchE2E => ({
  total: 2, passing: 2, failing: 0,
  jobs: [
    { name: 'periodic-ci-openshift-oadp-operator-oadp-1.6-5.0-e2e-test-aws-periodic', result: 'SUCCESS', started: '2026-12-15T04:01:30Z', url: 'https://prow/1' },
    { name: 'periodic-ci-openshift-oadp-operator-oadp-1.6-4.22-e2e-test-aws-periodic', result: 'FAILURE', started: '2026-12-15T04:01:20Z', url: 'https://prow/2' },
  ],
  ...partial,
})

describe('isFailureResult', () => {
  it('classifies prow results', () => {
    expect(isFailureResult('FAILURE')).toBe(true)
    expect(isFailureResult('ERROR')).toBe(true)
    expect(isFailureResult('failure')).toBe(true)
    expect(isFailureResult('SUCCESS')).toBe(false)
    expect(isFailureResult('PENDING')).toBe(false)
    expect(isFailureResult('UNKNOWN')).toBe(false)
  })
})

describe('shortE2EJobName', () => {
  it('strips periodic-ci- and -periodic', () => {
    expect(shortE2EJobName('periodic-ci-openshift-velero-oadp-1.6-4.22-e2e-test-aws-periodic'))
      .toBe('openshift-velero-oadp-1.6-4.22-e2e-test-aws')
  })
})

describe('checkGroups', () => {
  it('returns nothing when no CI data exists', () => {
    expect(checkGroups({})).toEqual([])
  })

  it('builds all three groups with expected titles', () => {
    const groups = checkGroups({
      pr_checks: prChecks(),
      branch_checks: branchChecks(),
      branch_e2e: branchE2E(),
    })
    expect(groups.map(g => g.id)).toEqual(['pr', 'branch', 'e2e'])
    expect(groups[0].title).toBe('Rebase PR #42')
  })

  it('omits rollup groups that report nothing', () => {
    const groups = checkGroups({
      pr_checks: prChecks({ total: 0, passing: 0 }),
      branch_checks: branchChecks({ total: 0, passing: 0 }),
    })
    expect(groups).toEqual([])
  })

  it('buckets e2e jobs by latest result', () => {
    const groups = checkGroups({ branch_e2e: branchE2E({ passing: 1, failing: 1 }) })
    const e2e = groups.find(g => g.id === 'e2e')!
    expect(e2e.passing).toBe(1)
    expect(e2e.failing.map(r => r.name)).toEqual([
      'periodic-ci-openshift-oadp-operator-oadp-1.6-4.22-e2e-test-aws-periodic',
    ])
    expect(e2e.failing[0].kind).toBe('failing')
    expect(e2e.jobs ?? e2e.failing[0].result).toBeTruthy()
    expect(e2e.failing[0].result).toBe('FAILURE')
  })

  it('treats non-SUCCESS/non-FAILURE periodics as pending', () => {
    const groups = checkGroups({
      branch_e2e: branchE2E({
        total: 1, passing: 0, failing: 0,
        jobs: [{ name: 'j', result: 'UNKNOWN', started: '', url: '' }],
      }),
    })
    expect(groups[0].pending).toHaveLength(1)
    expect(groups[0].failing).toHaveLength(0)
  })
})

describe('overallChecksState', () => {
  it('is none with no groups', () => {
    expect(overallChecksState([])).toBe('none')
  })

  it('is fail when any group has failures', () => {
    const groups = checkGroups({
      pr_checks: prChecks({
        failing: [{ name: 'x', url: '', e2e: false }],
        passing: 0, total: 1,
      }),
    })
    expect(overallChecksState(groups)).toBe('fail')
  })

  it('is pending when only pending items exist', () => {
    const groups = checkGroups({
      pr_checks: prChecks({
        pending: [{ name: 'x', url: '', e2e: true }],
        passing: 0, total: 1,
      }),
    })
    expect(overallChecksState(groups)).toBe('pending')
  })

  it('is ok when everything passes', () => {
    const groups = checkGroups({
      pr_checks: prChecks({ passing: 5 }),
      branch_checks: branchChecks({ passing: 2 }),
    })
    expect(overallChecksState(groups)).toBe('ok')
  })
})

describe('totalFailing', () => {
  it('sums failing rows across groups', () => {
    const groups = checkGroups({
      pr_checks: prChecks({
        failing: [
          { name: 'a', url: '', e2e: true },
          { name: 'b', url: '', e2e: false },
        ],
        passing: 0, total: 2,
      }),
      branch_e2e: branchE2E({ passing: 1, failing: 1 }),
    })
    expect(totalFailing(groups)).toBe(3)
  })
})
