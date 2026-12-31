// What each error page says. big/small: the walker's thought. retry: trying again may help.
const PAGES = {
  404: { big: '404', small: 'not found', title: 'This road doesn’t lead anywhere', text: 'The page you’re looking for has moved, or the link is wrong.' },
  500: { big: '500', small: 'server error', title: 'Something broke on our side', text: 'It isn’t anything you did. Try again in a moment.', retry: true },
  502: { big: '502', small: 'bad gateway', title: 'Our server isn’t answering', text: 'YATHRA is up, but the part behind it isn’t replying. Try again in a minute.', retry: true },
  503: { big: '503', small: 'unavailable', title: 'YATHRA is taking a short break', text: 'The server is busy or being updated. Try again in a few minutes.', retry: true },
  504: { big: '504', small: 'timed out', title: 'That took too long', text: 'The server didn’t reply in time. Try again in a moment.', retry: true },
  0: { big: 'No signal', small: 'can’t connect', title: 'We can’t reach YATHRA', text: 'Check your internet connection. If it works, our server may be down, so try again in a few minutes.', retry: true },
}

/** The page for a status; other server errors (501, 507…) read like a 500 but keep their number. */
export function errorInfo(code) {
  if (PAGES[code]) return { ...PAGES[code], code: Number(code) }
  return { ...PAGES[500], big: String(code), code: Number(code) }
}

/** Errors worth a full page: the server failed or could not be reached. Others are shown in place. */
export const isOutage = (status) => status === 0 || status >= 500
