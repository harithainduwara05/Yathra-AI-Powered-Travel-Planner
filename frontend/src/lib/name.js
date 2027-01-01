/** What is wrong with a person's name, or '' when it is fine. Must match _check_name in backend/app/schemas.py */
export function nameProblem(name) {
  const rest = name.replace(/[\s.'’\-\u200c\u200d]/g, '')
  if ((rest.match(/\p{L}/gu) ?? []).length < 2) return 'Enter your name, with at least 2 letters.'
  if (/[^\p{L}\p{M}]/u.test(rest)) return 'Use only letters, spaces, dots, hyphens and apostrophes.'
  return ''
}
