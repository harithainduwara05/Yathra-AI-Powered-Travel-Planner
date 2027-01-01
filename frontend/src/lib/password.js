// Must match _check_password in backend/app/schemas.py
export const PASSWORD_RULES = [
  { label: '8+ characters', ok: (p) => p.length >= 8 },
  { label: 'Uppercase letter', ok: (p) => /\p{Lu}/u.test(p) },
  { label: 'Lowercase letter', ok: (p) => /\p{Ll}/u.test(p) },
]

/** What is wrong with a new password, or '' when it is fine. */
export const passwordProblem = (p) =>
  PASSWORD_RULES.every((r) => r.ok(p)) ? '' : 'Use 8 or more characters with an uppercase and a lowercase letter.'
