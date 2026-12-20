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
// The ceiling lives in __tests__/e2e/a11yBaseline.test.ts, so raising it is a visible test-file diff.
// Critical-impact violations can never be baselined; they must be fixed.

export interface BaselineEntry {
  scan: string
  rule: string
  target: string
  reason: string
  tracking: string
}

// Approved in the red-phase triage on 2026-12-20 (dev/specs/e2e-p4-a11y/triage.md).
export const A11Y_BASELINE: BaselineEntry[] = [
  {
    scan: 'birdid',
    rule: 'link-in-text-block',
    target: '.text-link[href="mailto:birdwatching@mail.ru"]',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'birdid',
    rule: 'link-in-text-block',
    target: 'a[href$="feltkurs"]',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'certificates',
    rule: 'link-in-text-block',
    target: '.certificates_faqItem__lNTjx:nth-child(2) > .certificates_faqA__ZlWtT > .text-link[href="mailto:birdwatching@mail.ru"]',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'certificates',
    rule: 'link-in-text-block',
    target: '.certificates_faqItem__lNTjx:nth-child(4) > .certificates_faqA__ZlWtT > .text-link[href="mailto:birdwatching@mail.ru"]',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'expedition',
    rule: 'link-in-text-block',
    target: '.ConsentCheckbox_link__WFBkz',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'expedition:waiting-list',
    rule: 'link-in-text-block',
    target: '.ConsentCheckbox_link__WFBkz',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'home:cookie-banner',
    rule: 'link-in-text-block',
    target: '.cookie-consent_link__en2RO',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'oferta',
    rule: 'link-in-text-block',
    target: '.text-link',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'private-consultations:contact-modal',
    rule: 'link-in-text-block',
    target: '.ConsentCheckbox_link__WFBkz',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'private-parks',
    rule: 'link-in-text-block',
    target: '.text-link',
    reason: 'Link in running text is marked only by colour; underline or 3:1 contrast against the text is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A7',
  },
  {
    scan: 'admin:expeditions:new',
    rule: 'color-contrast',
    target: '.ImageUpload_emptyHint__p5QHQ',
    reason: 'ImageUpload hint text below 4.5:1; palette is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A9',
  },
  {
    scan: 'admin:team:new',
    rule: 'color-contrast',
    target: '.ImageUpload_emptyHint__p5QHQ',
    reason: 'ImageUpload hint text below 4.5:1; palette is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A9',
  },
  {
    scan: 'admin:users',
    rule: 'color-contrast',
    target: '.walks_badge__jQQhy',
    reason: 'USER role badge 4.2:1 on its background; badge palette is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A8',
  },
  {
    scan: 'admin:walks:new',
    rule: 'color-contrast',
    target: '.ImageUpload_emptyHint__p5QHQ',
    reason: 'ImageUpload hint text below 4.5:1; palette is a design decision',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A9',
  },
  {
    scan: 'home',
    rule: 'color-contrast',
    target: 'iframe >>> .metadata-item',
    reason: 'Apple Podcasts embed: third-party content inside an iframe we cannot restyle',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A10',
  },
  {
    scan: 'home',
    rule: 'color-contrast',
    target: 'iframe >>> .privacy > a',
    reason: 'Apple Podcasts embed: third-party content inside an iframe we cannot restyle',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A10',
  },
  {
    scan: 'home',
    rule: 'color-contrast',
    target: 'iframe >>> .show-link',
    reason: 'Apple Podcasts embed: third-party content inside an iframe we cannot restyle',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A10',
  },
  {
    scan: 'home:mobile',
    rule: 'color-contrast',
    target: 'iframe >>> .metadata-item',
    reason: 'Apple Podcasts embed: third-party content inside an iframe we cannot restyle',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A10',
  },
  {
    scan: 'home:mobile',
    rule: 'color-contrast',
    target: 'iframe >>> .privacy > a',
    reason: 'Apple Podcasts embed: third-party content inside an iframe we cannot restyle',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A10',
  },
  {
    scan: 'home:mobile',
    rule: 'color-contrast',
    target: 'iframe >>> .show-link',
    reason: 'Apple Podcasts embed: third-party content inside an iframe we cannot restyle',
    tracking: 'dev/specs/e2e-p4-a11y/triage.md A10',
  },
]
