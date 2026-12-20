// Violation baseline for the a11y project (e2e-p4-a11y).
// Each entry accepts a known pre-existing violation so the scan can still gate new ones.
// Guard: __tests__/e2e/a11yBaseline.test.ts enforces the rules below.
//
// Rules for every entry:
//   scan     — a key from A11Y_SCANS
//   rule     — axe rule id, e.g. "color-contrast" (lowercase, digits and hyphens only)
//   target   — axe's exact CSS selector for the node (no wildcards)
//   reason   — why this cannot be fixed now (design decision, many files, etc.)
//   tracking — the spec name or issue number that owns this debt
//
// A11Y_BASELINE_CEILING is raised only when new entries are approved by the owner.
// Critical-impact violations can never be baselined; they must be fixed.

export interface BaselineEntry {
  scan: string
  rule: string
  target: string
  reason: string
  tracking: string
}

export const A11Y_BASELINE: BaselineEntry[] = [
  // Empty until the red-phase triage is complete and the owner approves each row.
]

/** Raise only after owner approval; the guard fails when A11Y_BASELINE.length exceeds this. */
export const A11Y_BASELINE_CEILING = 0
