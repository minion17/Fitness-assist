import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
const consentCss = readFileSync('src/index.css', 'utf8')
const questionnaireCss = readFileSync('src/questionnairePoster.css', 'utf8')

const declaration = (css: string, selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rule = css.match(new RegExp(escaped + '\\s*\\{([^}]*)\\}'))
  expect(rule, selector).not.toBeNull()
  return rule![1].replace(/\s+/g, '')
}

test('registration uses compact square indicators and preserves the keyboard focus surface', () => {
  expect(declaration(consentCss, '.consent .consent-check > .consent-mark')).toContain('border-radius:6px')
  expect(declaration(consentCss, '.consent .consent-check input:focus-visible + .consent-mark')).not.toContain('border-radius:50%')
  expect(declaration(consentCss, '.consent .consent-check input:checked + .consent-mark')).toContain('color:var(--accent-text)')
  expect(declaration(questionnaireCss, '.basic-q-options i,.basic-q-goal i')).toContain('border-radius:5px')
  expect(declaration(questionnaireCss, '.basic-q-options button[aria-pressed=true] i,.basic-q-goal[aria-pressed=true] i')).toContain('background:transparent')
})
