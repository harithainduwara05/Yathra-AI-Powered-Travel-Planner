"""Can the trip really be driven in its days? Checks the hours on the road per day and, when it is too
much, works out what would fix it: more days, or fewer stops.

Code, not the LLM, so the answer is the same every time and also holds for plans Gemini writes.
"""

from . import geo, routing

LONG_DAY_HOURS = 7.0  # more than this leaves little time to see anything
MAX_DAY_HOURS = 9.0  # more than this is not a realistic or safe day on Sri Lankan roads
MAX_SUGGESTED_DAYS = 30


def _hours(legs: dict, a: str, b: str) -> float:
    """Drive time between two places; a leg the router did not price uses the built-in estimate."""
    if a == b:
        return 0.0
    return legs[a, b] if (a, b) in legs else routing.mock_leg(a, b, False)["drive_hours"]


def stops_per_day(start: str, order: list[str], legs: dict, n_days: int) -> list[list[str]]:
    """Which stops each day covers, in route order; a day without a new stop stays at the last one.

    The stops are spread evenly, but moved to other days when that avoids a day with too much driving
    (for example reaching the last stop and driving home on the same day). legs: (from, to) -> hours.
    """
    n = len(order)
    into = [_hours(legs, a, b) for a, b in zip([start, *order], order)]  # the drive to each stop
    home = _hours(legs, order[-1], start)
    # The day an even spread reaches each stop
    even = [next(d for d in range(n_days) if max((d + 1) * n // n_days, d * n // n_days + 1) > i) for i in range(n)]

    # best[i]: (worst day so far, distance from the even spread, stops reached by the end of each day)
    best: dict[int, tuple] = {0: (0.0, 0, ())}
    for day in range(n_days):
        nxt: dict[int, tuple] = {}
        for done, (worst, moved, ends) in best.items():
            for upto in range(max(done, 1), n + 1):  # the first stop is always reached on day 1
                hours = sum(into[done:upto]) + (home if day == n_days - 1 else 0.0)
                option = (max(worst, hours, LONG_DAY_HOURS),  # days shorter than this are all fine
                          moved + sum(abs(day - even[i]) for i in range(done, upto)), (*ends, upto))
                if upto not in nxt or option < nxt[upto]:
                    nxt[upto] = option
        best = nxt
    ends = best[n][2]
    return [order[a:b] or [order[b - 1]] for a, b in zip((0, *ends), ends)]


def _hours_per_day(start: str, order: list[str], legs: dict, n_days: int) -> list[float]:
    """Hours of driving each day, with the drive home on the last one."""
    here, out = start, []
    for stops in stops_per_day(start, order, legs, n_days):
        total = 0.0
        for s in stops:
            total += _hours(legs, here, s)
            here = s
        out.append(total)
    out[-1] += _hours(legs, here, start)
    return out


def _level(hours: float) -> str:
    return "impossible" if hours > MAX_DAY_HOURS else "long" if hours > LONG_DAY_HOURS else "ok"


def _days_needed(start: str, order: list[str], legs: dict, n_days: int, limit: float) -> int | None:
    """The fewest days, from n_days up, that keep every day within the limit."""
    return next((n for n in range(n_days, MAX_SUGGESTED_DAYS + 1)
                 if max(_hours_per_day(start, order, legs, n)) <= limit), None)


def _stops_to_drop(start: str, order: list[str], legs: dict, n_days: int, limit: float) -> list[str]:
    """Leave out the stop that shortens the worst day most, until the trip fits. Empty if it never does."""
    left, dropped = list(order), []
    while max(_hours_per_day(start, left, legs, n_days)) > limit:
        if len(left) == 1:
            return []
        worst = min(left, key=lambda s: max(_hours_per_day(start, [x for x in left if x != s], legs, n_days)))
        left.remove(worst)
        dropped.append(worst)
    return dropped


def _fixes(start: str, order: list[str], legs: dict, n_days: int, level: str) -> list[dict]:
    """Changes that make the trip work: more days, or fewer places. Comfortable days if possible; for an
    impossible trip, otherwise at least days that can be driven."""
    limits = [LONG_DAY_HOURS, MAX_DAY_HOURS] if level == "impossible" else [LONG_DAY_HOURS]
    found: list[tuple[int, list[str]]] = []
    days = next(filter(None, (_days_needed(start, order, legs, n_days, x) for x in limits)), None)
    if days:
        found.append((days, []))
    elif level == "impossible" and len(order) > 1:
        # Two places are too far apart for one day, however long the trip: leave one of them out
        for limit in limits:
            options = [(d, [s]) for s in order
                       if (d := _days_needed(start, [x for x in order if x != s], legs, n_days, limit))]
            if options:
                found.append(min(options, key=lambda o: o[0]))
                break
    if level == "impossible" and not any(d == n_days for d, _ in found):
        drop = next(filter(None, (_stops_to_drop(start, order, legs, n_days, x) for x in limits)), None)
        if drop:
            found.append((n_days, drop))
    return [{"days": d, "drop": [{"slug": s, "name": geo.place(s)["name"]} for s in drop]} for d, drop in found]


def assess(start: str, order: list[str], legs: list[dict], n_days: int) -> dict:
    """level: ok, long (tiring) or impossible, judged by the worst day; `fixes` say what would solve it."""
    known = {(l["from"], l["to"]): l["drive_hours"] for l in legs}
    hours = _hours_per_day(start, order, known, n_days)
    worst = max(hours)
    level = _level(worst)
    message = ""
    if level != "ok":
        message = (f"Day {hours.index(worst) + 1} has about {worst:.0f} hours of driving. "
                   + ("That cannot be done in one day." if level == "impossible"
                      else "That leaves little time to see the places."))
        far = max(legs, key=lambda l: l["drive_hours"])
        if far["drive_hours"] > MAX_DAY_HOURS:
            message += (f" {geo.place(far['from'])['name']} to {geo.place(far['to'])['name']} alone takes about "
                        f"{far['drive_hours']:.0f} hours.")
    return {
        "level": level, "message": message, "max_day_hours": round(worst, 1),
        "days": [{"day": i + 1, "hours": round(h, 1), "level": _level(h)} for i, h in enumerate(hours)],
        "fixes": [] if level == "ok" else _fixes(start, order, known, n_days, level),
    }
