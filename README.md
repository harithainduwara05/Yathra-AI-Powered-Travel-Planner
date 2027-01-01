# YATHRA: AI-Powered Travel Planner for Sri Lanka

> **For AI assistants and new contributors:** read this whole file before changing anything.
> It records what exists, how it fits together, the decisions behind it, what is still missing,
> and a dated log of every piece of work. **Update the "Project status" and "Work log" sections
> after every task.**

YATHRA is a travel planner for Sri Lanka. It builds personalised itineraries that adapt to real-time
weather and safety news, stay within the traveller's budget, and recommend local businesses along the
route. It began as the proposal *"Dynamic AI Travel Assistant with Context-Aware Routing & Local
Business Integration"* for the AIconomy International AI Challenge 2026/27 (University of Colombo).

From the proposal:

- **Problem:** static planners fail when weather or safety issues strike, and local businesses along
  transit routes are invisible on navigation apps.
- **Solution:** dynamic itineraries using NLP over real-time news, weather analytics, and a spatial
  engine that matches local businesses to the route and budget (a B2B2C partner marketplace).
- **Success targets:** at least 70% less trip-planning and re-routing time, and itinerary spending
  within ±5% of the stated budget.
- **Milestones:** (1) research and data: weather, mapping and news APIs plus the partner database;
  (2) build and test: the AI assistant and budget-aware routing engine; (3) pilot along a regional
  corridor.

---

## Contents

1. [Project status](#1-project-status)
2. [Tech stack](#2-tech-stack)
3. [Repository structure](#3-repository-structure)
4. [Getting started](#4-getting-started)
5. [Environment variables](#5-environment-variables)
6. [Backend API](#6-backend-api)
7. [Frontend](#7-frontend)
8. [Key decisions](#8-key-decisions)
9. [Conventions](#9-conventions)
10. [Known issues and gotchas](#10-known-issues-and-gotchas)
11. [Work log](#11-work-log)

---

## 1. Project status

_Last updated: 2027-01-01_

| Area | Status |
|---|---|
| Landing page (`/`) | ✅ Done: hero, destinations, AI planner preview, features, how it works, footer |
| Login page (`/login`, `/partners/login`) | ✅ Done, connected to the backend with separate traveller and partner portals |
| Sign up page (`/signup`) | ✅ Done, connected to the backend (creates `traveller` accounts) |
| Onboarding (`/onboarding`) | ✅ Done: 2 steps (interests and travel style, then home city, travellers and language) after sign up |
| Dashboard overview (`/dashboard`) | ✅ Done: next trip with countdown, weather, stats, rain warnings, drafts, recommended places |
| Trips (`/dashboard/trips…`) | ✅ Done: list (upcoming, drafts, past), 3-step plan form (create and edit), detail page, delete |
| Profile (`/dashboard/profile`) | ✅ Done: tabs for profile (picture, name, travel preferences) and security (password, delete the account with 10 days to keep it) |
| Weather API (Open-Meteo) | ✅ Done: current and 7-day forecast through the backend, cached 30 min |
| Explore and saved places | ⛔ Not started: shown as "Coming soon" in the sidebar |
| Auth API (register, login, me) | ✅ Done: JWT plus bcrypt, role separation (`traveller` vs `partner`) |
| Email code when signing up | 🟡 Done for travellers and partners, works locally with Gmail; the live server still needs the `SMTP_*` settings in its `.env` (section 5), until then it asks for no code |
| Continue with Google (log in and sign up, travellers and partners) | 🟡 Done; the keys and both redirect addresses were accepted by Google. Not tried with a real Google account yet; the live server still needs the `GOOGLE_CLIENT_*` settings |
| Forgot password (`/forgot-password`, `/partners/forgot-password`) | ✅ Done: email, 6-digit code, new password; needs the `SMTP_*` settings |
| Terms of Service and Privacy Policy (`/terms`, `/privacy`) | 🟡 Written to match what the app does; not checked by a lawyer |
| AI trip planner (`POST /api/trips/{id}/plan`) | ✅ Working with real keys: Google routes, live weather, cost from `budget_model.pkl`, LLM day plan, route map; 10 plans per user per day |
| Trip feasibility check | ✅ Done: warns when a day has too much driving and offers one-click fixes (more days, fewer places); also given to the AI planner and YATHRA AI chat |
| YATHRA AI chat (side panel on every dashboard page, `POST /api/chat`) | ✅ Done: LLM with tools (destinations, weather, cost model, my trips, save trip); text and voice (English/Sinhala) |
| Saved trip plans | ✅ Done: the last plan per trip is stored (`trip_plans`) and reloads after a refresh; dropped when the route, dates or group change |
| Transport cost model (`buget _predicter/`) | ✅ Trained LightGBM (test R² 0.989, MAPE 7.2%), loaded by the backend |
| Maps API (Google Routes) | 🟡 Code done, untested with a real key; mock router used until `GOOGLE_MAPS_API_KEY` is set |
| Places near your stops (trip page) | ✅ Done: verified partners first (best rated, free on your dates), Google Maps places (Places API New) fill the gaps and are never shown as verified |
| Place details panel | ✅ Done: photos, contact, rooms/services with prices for your dates, booking request, reviews; Google places show Google rating, hours and a "not checked" note |
| Traveller reviews of partners | ✅ Done: one per accepted booking once it has started; average shown everywhere and used in partner ranking |
| Trip cost with partner prices | ✅ Done: the plan's cost card uses partner prices where a partner was picked and marks each line "partner price" or "estimate" |
| Live travel alerts from news | ✅ Done: Ada Derana, Newswire and EconomyNext RSS sorted by Gemini (keyword rules as fallback); own page "Live alerts" (`/dashboard/alerts`, in the menu), also on the trip page and overview, given to the AI planner and to YATHRA AI chat (`get_travel_alerts`) |
| Plan change warnings (weather, news) | ✅ Done: trips of the next 7 days are checked every hour; the traveller is warned and decides, plans are never changed automatically |
| Partner site (`/partners`, `/partners/login`, join steps, dashboard) | ✅ Done: dedicated partner login, "For Travellers" switch, sliding active-section nav underline, mobile menu, 6-step sign-up, bookings, services, photos, blocked dates |
| Partners in AI trip plans | ✅ Done: matched by place, dates, group size, budget and rating; shown as cards under the plan, as lines in the day plan, and used by YATHRA AI chat |
| Partner booking requests from travellers | ✅ Done: "Request booking" in the place panel; `/dashboard/bookings` lists answers, cancels and rates. Partners have 2 days at most to answer, then the request is cancelled. An accepted booking is only cancelled when the partner agrees. Emails both ways. The email for a new request is made by the partner team |
| Admin panel (approve partners) | ⛔ Not started: new businesses are approved automatically (`PARTNER_AUTO_APPROVE`) |
| Tests | 🟡 142 backend tests (`backend/tests/`); the site itself is checked by hand and in headless Chrome |
| CI and automatic deploy to Oracle Cloud (GitHub Actions) | ✅ Done: every push to `main` is tested and deployed to https://yathratravel.duckdns.org (section 4.5) |
| Database migrations | 🟡 `create_all` plus idempotent startup migration for `users.role` (Alembic still pending) |

**Suggested next steps (phase 2):** add real Gemini and Google Maps keys and test them, save
generated plans to the database, make `budget_lkr` optional in the trip form (the planner now
predicts the cost), show the route on a map, Alembic migrations. **Phase 3:** live re-planning, safety news, partner stops.

### Trip planner pipeline (implemented 2026-12-20)

The user gives only stops, dates, travellers and travel style. `backend/app/planner/` fills in the
rest and every outside service has a fallback, so it runs with no keys at all:

| Step | File | With a key / online | Fallback |
|---|---|---|---|
| Routes (user order, shortest loop, no-expressway loop) | `routing.py` | Google Routes API: distance, drive time, live traffic, expressway km | Straight-line distance × road factor, known expressway corridors (E01, E03, E04) |
| Weather per stop and day | `weather.py` | Open-Meteo forecast (up to 16 days ahead, no key) | Monsoon pattern by month and region |
| Transport cost | `budget.py` | `budget_model.pkl` fed the 23 inputs it was trained on (from route, dates and a vehicle profile) | none needed (bus/train use per-km fares) |
| Stay, food, activities | `budget.py` | rule-based per travel style | |
| Route choice + day-by-day plan | `ai.py` | Gemini (JSON output, checked against the facts) | Deterministic planner: indoor sights on wet days |

Routes are scored as transport cost + 2,000 LKR per drive hour + 4,000 LKR per rain-risk point.
Gemini may only choose among the computed routes and never supplies prices or distances; if its
answer is malformed, the mock planner is used. The response's `sources` field says which service
actually ran, and the trip page shows it.

### Planned AI architecture (agreed, partly implemented)

One **Gemini planner** (function calling) acts as the brain and calls **tool agents**. Only the
planner and the safety classifier use a language model; facts and numbers come from APIs and code.

| Agent / tool | Job | Model | Free source |
|---|---|---|---|
| Planner (`/api/trips/plan`) | understands the request, calls tools, writes the itinerary as JSON | Gemini | Gemini API free tier |
| `get_weather()` | forecast per place and time slot, "indoor" flag from rules | none | Open-Meteo |
| `get_route()` | best stop order, real distances and drive times | none | OpenRouteService / OSRM |
| `find_places()` | attractions, food, stays and partner businesses near the route, within budget | none | OpenStreetMap Overpass + own DB |
| `check_safety()` | classifies news for risky areas | small LLM | GDELT / news RSS + Groq |
| `price_plan()` | cost per stop and total, enforces ±5% of budget | none (code) | own code |
| Re-plan monitor | every 30 min checks weather and news for active trips, re-plans affected days | none (code) | APScheduler |

The backend validates Gemini's JSON with Pydantic and the budget check before saving (one retry on
failure). All API keys stay in `backend/.env`; the frontend only calls the FastAPI backend.
Full diagram: https://claude.ai/artifact/4APpcuE7KJnv5uhGYsRyDr (private to the owner until shared).
Why not four separate LLM agents: more calls (slower, about 4× the free quota) and models guessing
distances and costs, with errors passing from one agent to the next.

---

### Trip feasibility (implemented 2026-12-31)

`backend/app/planner/feasibility.py`, fixed rules, not the LLM. Hours of driving per day: up to 7 is fine,
over 7 is `long`, over 9 is `impossible` (`LONG_DAY_HOURS`, `MAX_DAY_HOURS`). The worst day sets the level of
the plan. `fixes` lists changes that were checked to work: `{days, drop: [{slug, name}]}`. Stops are spread
evenly over the days, but moved when that avoids a day with too much driving. The plan response has it as
`feasibility`; plans saved earlier get it when they are opened. Hours are by road, also for bus and train trips.

### Partner matching (implemented 2026-12-22)

`backend/app/planner/partners.py` uses fixed rules, not the LLM, so prices and partners are never invented:

1. **Filter:** approved and not paused, within 25 km of a stop (or the stop is in its service areas),
   free on those dates (`app/availability.py`), and large enough for the group.
2. **Score:** price against the budget 35, traveller rating 20, distance 20, shared interests 15,
   complete listing 10. The rating is a Bayesian average (`app/reviews.py`: every business starts as
   3 reviews of 4.0 stars), so one 5-star review cannot beat forty 4.8-star ones, and a new business
   is not buried.
3. **Fit the budget:** picks are kept only while the total stays inside the trip budget.

`plan_trip` returns the picks in `partners: {picks, budget}` and adds a line for each to the day plan.
The main `budget` is still the average-based estimate; the trip page shows `partners.budget` (the same
total with partner prices) when there are picks. YATHRA AI chat uses the same code through its
`find_partners` tool, which now also returns each partner's rating.

### Live travel alerts from news (implemented 2026-12-26)

`backend/app/news.py`, no API key needed for the news itself:

1. **Read:** RSS feeds of Ada Derana, Newswire and EconomyNext, stories from the last 72 hours. At most
   every 15 minutes, and only when someone asks for alerts (no background job). NewsFirst refuses bots
   and GDELT rate-limits hard (429), so they are not used.
2. **Sort:** Gemini decides per story whether it changes a visitor's travel (floods, landslides, road and
   rail disruption, strikes, curfews, outbreaks, park closures, fuel or power cuts), the category, the
   severity (high / medium / low), the affected destinations (catalog slugs only, never guessed),
   whether it is island-wide, and one line of advice. Its answer is checked against the allowed values.
   Without a key or when Gemini fails, keyword rules do the same roughly (towns and districts map to
   destinations, e.g. Badulla → Ella; anniversaries are skipped), and Gemini re-sorts them later.
3. **Store:** every story read goes into `news_items` (headline, link, short excerpt, our advice) so it
   is sorted once; stories older than 7 days are deleted. The story itself stays on the publisher's site.
4. **Use:** `GET /api/news/alerts`; the "Live alerts" page (`/dashboard/alerts`: all of Sri Lanka or one coming trip, plus where the news comes from and which sources answered), the trip page ("Travel alerts", with other alerts in Sri Lanka
   folded), the overview ("In the news"), the AI planner (alerts go into Gemini's facts and serious ones
   into the plan's warnings) and YATHRA AI chat (`get_travel_alerts`).

### Places near your stops (implemented 2026-12-26)

`GET /api/trips/{id}/nearby` (`backend/app/planner/places.py`) lists up to 6 places per stop in three
groups: Stay, Eat, Do (vehicle hire is left out: the plan picks one for the whole trip).

1. **Verified partners first:** approved, active, near the stop. Sorted by the Bayesian rating, then by
   being free on the days the saved plan spends there, then by distance. Each shows "from" price and
   whether it is free on those dates (only known once a plan is saved).
2. **Google Maps fills the gap:** when a group has fewer than 6 partners, the best-rated Google places
   within 12 km are added (`planner/google_places.py`, Places API New: Nearby Search, rank by
   popularity, re-sorted by a Bayesian rating with a 50-review prior). A Google place within 150 m of a
   partner, or with the same name, is dropped as a duplicate. They are labelled "Google Maps", never
   "verified", and have no YATHRA price or booking.
3. **Details:** `GET /api/places/partners/{id}?start&end&guests` gives services with a price and
   availability for those dates, reviews and the traveller's own bookings there.
   `GET /api/places/google/{place_id}` gives Google's rating, phone, website and hours.
4. **Photos:** Google photo URLs need the API key, so the browser gets `/api/places/photo?ref&sig`
   (signed with `JWT_SECRET_KEY`), and the server redirects to Google's key-free photo address.

Google results are cached in memory for 30 minutes (never in the database), per destination and group,
so repeat visits do not pay for the same search again. Without `GOOGLE_MAPS_API_KEY`, or when Google
fails, only partners are shown.

## 2. Tech stack

**Frontend** (`frontend/`)

| Package | Version | Purpose |
|---|---|---|
| React | 19.3 | UI |
| Vite | 8.4 | Dev server and build |
| Tailwind CSS | 4.3 (via `@tailwindcss/vite`) | Styling. v4 has no `tailwind.config.js`; the theme lives in `src/index.css` under `@theme` |
| React Router | 7.18 | Routing |
| lucide-react | 1.94 | Icons. Brand logos are not in Lucide, so they are in `BrandIcons.jsx` |
| leaflet | 1.9 | Route map on the trip plan (`RouteMap.jsx`), OpenStreetMap tiles, lazy-loaded |
| oxlint | 1.97 | Linting (`npm run lint`) |

**Backend** (`backend/`)

| Package | Version | Purpose |
|---|---|---|
| FastAPI | 0.168 | API |
| Uvicorn | 0.58 | ASGI server |
| SQLAlchemy | 2.1 | ORM |
| psycopg (binary) | 3.3 | PostgreSQL driver |
| pydantic-settings | 2.16 | Loads `.env` |
| PyJWT | 2.15 | JWT tokens |
| bcrypt | 5.1 | Password hashing |
| email-validator | 2.4 | `EmailStr` validation |

Runtime versions used in development: Node 22, Python 3.14, PostgreSQL (any recent version).

---

## 3. Repository structure

```
.
├── README.md                  ← this file (keep it up to date)
├── .github/workflows/ci.yml   ← tests, lint and build on every push and pull request; deploys main
├── deploy/                    ← deploy.sh (run by the pipeline), setup-server.sh (one time), known_hosts
├── .gitignore                 ← ignores node_modules, .venv, dist, all .env files, local tooling
├── backend/
│   ├── .env.example           ← copy to .env (never commit .env)
│   ├── requirements.txt
│   ├── seed_dummy_users.py    ← dev only: 4 test accounts
│   ├── seed_demo_partners.py  ← dev only: 5 "(Demo)" businesses and bookings (`--remove` deletes them)
│   ├── tests/                 ← python -m unittest discover tests
│   ├── uploads/               ← partner photos and people/ = profile pictures (created on first upload, not committed)
│   └── app/
│       ├── main.py            ← FastAPI app, CORS, creates tables on startup, /api/health
│       ├── config.py          ← Settings read from .env (pydantic-settings)
│       ├── database.py        ← engine, SessionLocal, Base, get_db dependency
│       ├── catalog.py         ← destinations (16, with coordinates) and allowed preference values
│       ├── models.py          ← SQLAlchemy models (User, UserPreferences, Trip)
│       ├── schemas.py         ← Pydantic request and response models
│       ├── partner_schemas.py ← the same for partners and bookings
│       ├── availability.py    ← free places per day, units needed, booking price
│       ├── security.py        ← bcrypt hashing, JWT create/verify, get_current_user
│       ├── planner/           ← trip planner pipeline (see "Trip planner pipeline" in section 1)
│       │   ├── service.py     ← orchestrates routes → weather → cost → AI
│       │   ├── routing.py     ← Google Routes API or mock router
│       │   ├── weather.py     ← Open-Meteo or monsoon climate
│       │   ├── budget.py      ← loads budget_model.pkl, vehicle profiles, 23 model inputs, other costs
│       │   ├── ai.py          ← Gemini or mock planner
│       │   ├── feasibility.py ← driving hours per day, spreading stops over days, fixes
│       │   ├── partners.py    ← partner matching (see "Partner matching" in section 1)
│       │   └── geo.py         ← provinces, terrain, expressways, highlights per destination
│       └── routers/
│           ├── auth.py        ← /api/auth/email-code, /register, /login, /me
│           ├── profile.py     ← /api/profile (name, preferences, password)
│           ├── trips.py       ← /api/trips CRUD (owner only) + /api/trips/{id}/plan
│           ├── places.py      ← /api/destinations, /api/weather/{slug}
│           ├── partners.py    ← /api/partners (photos, businesses, services, blocked dates, replies)
│           ├── bookings.py    ← /api/bookings (traveller side)
│           └── chat.py        ← /api/chat (YATHRA AI; logic in app/assistant.py)
└── frontend/
    ├── .env.example           ← VITE_API_URL
    ├── index.html             ← fonts (Plus Jakarta Sans, Caveat), meta, title
    ├── vite.config.js
    ├── public/
    │   ├── favicon.svg
    │   └── images/            ← real Sri Lanka photos + CREDITS.md (licences); webp/ = small copies, made by scripts/make_photos.py
    └── src/
        ├── main.jsx
        ├── App.jsx            ← routes and ScrollToTop
        ├── index.css          ← DESIGN SYSTEM: theme tokens, glass classes, auth sizing
        ├── lib/api.js         ← fetch wrapper, token storage (session cookie), all endpoints
        ├── lib/travel.js      ← labels (interests, styles, transport), date and LKR helpers, trip phase, weather codes
        ├── context/AuthContext.jsx   ← user, login, register, logout, session restore
        ├── lib/partners.js    ← partner categories, units, form checks
        ├── context/PartnerContext.jsx ← businesses, selected business, bookings (refreshed every 60 s)
        ├── context/ProfileContext.jsx ← preferences + destination list for signed-in pages
        ├── data/destinations.js      ← destination card content
        ├── components/
        │   ├── ui/Button.jsx         ← variants: primary | glass | outline | light; renders Link/a/button
        │   ├── ui/Input.jsx          ← labelled input with icon and password show/hide; Checkbox
        │   ├── ui/GlassCard.jsx      ← frosted surface (strong = more opaque)
        │   ├── ui/Field.jsx          ← Select, Textarea, ChipGroup (single or multi toggle chips)
        │   ├── ui/States.jsx         ← Spinner, ErrorState, PageHeader
        │   ├── dashboard/DashboardLayout.jsx ← sidebar (desktop), bottom nav (mobile), onboarding gate
        │   ├── dashboard/TripPlan.jsx        ← AI trip plan: summary, tabs, settings
        │   ├── dashboard/plan/               ← its parts: DayExplorer, RouteOptions, CostPanel, PlanPartners, GoodToKnow, Feasibility
        │   ├── ui/Tabs.jsx                   ← pill tabs with arrow keys
        │   ├── dashboard/TripCard.jsx        ← trip card + PhaseBadge
        │   ├── dashboard/WeatherCard.jsx     ← weather card + useWeather hook
        │   ├── dashboard/PlaceImage.jsx      ← place photo, or a gradient when there is none
        │   ├── partners/             ← PartnerLayout, PhotoUpload, LocationPicker, BusinessFields, ServiceFields, BookingCard
        │   ├── Navbar.jsx            ← glass navbar, scroll spy, mobile menu
        │   ├── Footer.jsx
        │   ├── Logo.jsx              ← "YATHRA" wordmark + "AI Travel Planner" tagline
        │   ├── DestinationCard.jsx
        │   ├── AuthLayout.jsx        ← split auth layout, Alert, SocialAuth (Google UI)
        │   ├── ProtectedRoute.jsx
        │   ├── Reveal.jsx            ← fade-up on scroll (IntersectionObserver)
        │   └── BrandIcons.jsx        ← Google, Facebook, Instagram, X, YouTube SVGs
        └── pages/
            ├── Landing.jsx
            ├── Login.jsx
            ├── Signup.jsx
            ├── Onboarding.jsx
            ├── partners/      ← PartnerLanding, PartnerJoin, PartnerOverview, PartnerBookings, PartnerServices, PartnerBusiness
            └── dashboard/     ← Overview, Trips, TripForm (new + edit), TripDetail, Profile
```

Kept locally but **not committed** (in `.gitignore`): the proposal PDF (it contains team phone
numbers and emails), the `Journey Planner UI Showcase.png` design reference, and `.github/modernize/`
(local VS Code extension files).

---

## 4. Getting started

### 4.1 Database (PostgreSQL)

```sql
CREATE DATABASE journey_planner;
```

(The database is still named `journey_planner` from before the rename to YATHRA. You can rename it,
but update `DATABASE_URL` to match.)

### 4.2 Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env      # then set DATABASE_URL and JWT_SECRET_KEY
uvicorn app.main:app --reload
```

- API: http://localhost:8000, interactive docs: http://localhost:8000/docs
- Tables are created automatically on startup.
- Generate a JWT secret: `python -c "import secrets; print(secrets.token_urlsafe(64))"`
- Dummy accounts for local testing: `python seed_dummy_users.py` (from `backend`, venv active).
  Creates `kasun@`, `nimali@`, `tharindu@` and `sachini@example.com`, all with password `Test@1234`.
  Skips emails that already exist. Dev only: never run it against a real database.
- Demo partners: `python seed_demo_partners.py` adds 5 businesses with bookings, plus `partner@` and
  `traveller@example.com` (same password). `--remove` deletes them. Dev only.
- Tests: `python -m unittest discover tests` (SQLite in memory, no keys needed).

### 4.3 Frontend

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev        # http://localhost:5173
npm run build      # production build into dist/
npm run lint       # oxlint
```

### 4.4 Quick API smoke test without PostgreSQL

The backend works with SQLite for a quick check (testing only):

```powershell
cd backend
pip install httpx2              # needed by FastAPI's TestClient
$env:DATABASE_URL = "sqlite:///./smoke.db"
python -c "from fastapi.testclient import TestClient; from app.main import app; c=TestClient(app).__enter__(); print(c.post('/api/auth/register', json={'full_name':'T','email':'t@x.com','password':'Secret123'}).status_code)"
```

### 4.5 Deploying (GitHub Actions to Oracle Cloud)

Site: https://yathratravel.duckdns.org (Ubuntu VM, nginx, systemd service `fastapi`, PostgreSQL on the same machine).

Every push to `main` runs the tests, lint and build. If all pass, the release is sent over SSH and `deploy/deploy.sh`
checks that the new code starts with the server's Python, swaps it in, restarts the backend and calls `/api/health`.
If the backend does not answer, the previous version is put back and the run fails. The frontend is built on GitHub
because the server has only 1 GB of memory.

- **Not touched by a deploy:** the database, `backend/.env` and `backend/uploads`. New settings must be added to
  the server's `.env` by hand, followed by `sudo systemctl restart fastapi`.
- **Do not edit code on the server:** the next deploy replaces it.
- **One-time setup:** open TCP 443 in the Oracle Cloud security list, run `deploy/setup-server.sh` on the server, and
  save the private key it makes as the GitHub Actions secret `DEPLOY_SSH_KEY`.
- **Deploy again by hand:** GitHub, Actions, "CI and deploy", "Run workflow".
- A rollback restores code only. Database changes made at startup and newly installed Python packages stay.

---

## 5. Environment variables

**`backend/.env`** (secrets, never commit)

| Variable | Example | Notes |
|---|---|---|
| `DATABASE_URL` | `postgresql+psycopg://postgres:PASSWORD@localhost:5432/journey_planner` | SQLAlchemy URL (psycopg 3 driver) |
| `JWT_SECRET_KEY` | long random string | Signs tokens. Changing it logs everyone out |
| `JWT_ALGORITHM` | `HS256` | |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `1440` | One day |
| `LOGIN_MAX_ATTEMPTS` | `5` | Wrong passwords for one account from one address before it is locked; an address gets 4 times as many over all accounts |
| `LOGIN_LOCK_MINUTES` | `15` | How long the lock lasts |
| `SMTP_HOST`, `SMTP_PORT` | `smtp.gmail.com`, `587` | Email service for sign-up codes (587 = STARTTLS, 465 = SSL). **Empty host = no code is asked for** |
| `SMTP_USER`, `SMTP_PASSWORD` | `you@gmail.com`, app password | Gmail needs an [app password](https://myaccount.google.com/apppasswords), not the normal one |
| `SMTP_FROM` | `YATHRA <you@gmail.com>` | Sender people see; empty = `SMTP_USER` |
| `EMAIL_CODE_MINUTES` | `10` | How long a code works |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated list |
| `GEMINI_API_KEY` | empty | Empty = mock planner |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | |
| `PLAN_DAILY_LIMIT` | `10` | AI trip plans per user per day (Sri Lanka time); `0` = no limit |
| `AI_AT_ONCE` | `60` | AI answers and plans made at the same time; more people wait in line |
| `SITE_URL` | `https://yathratravel.duckdns.org` | For links in emails |
| `CHAT_DAILY_LIMIT` | `14` | YATHRA AI messages per user per day (Sri Lanka time); `0` = no limit. Restart the backend after a change |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from [Google Cloud](https://console.cloud.google.com/apis/credentials) | Continue with Google. Redirect URIs: `http://localhost:8000/api/auth/google/callback` and `https://yathratravel.duckdns.org/api/auth/google/callback`. Empty = off |
| `GOOGLE_MAPS_API_KEY` | empty | Needs the Routes API enabled. Empty = mock router |
| `BUDGET_MODEL_DIR` | empty | Folder with `features.py` and `artifacts/budget_model.pkl`; empty = `buget _predicter/` |
| `PARTNER_AUTO_APPROVE` | `true` | `false` leaves new businesses pending; there is no approval page yet |
| `UPLOAD_DIR` | empty | Folder for partner photos; empty = `backend/uploads/` |
| `FUEL_PRICE_PETROL_92`, `_PETROL_95`, `_AUTO_DIESEL`, `_SUPER_DIESEL` | `405`, `490`, `397`, `530` | LKR/l. Kept inside the range the cost model was trained on |

**`frontend/.env`** (public: only `VITE_*` values reach the browser, so never put secrets here)

| Variable | Example |
|---|---|
| `VITE_API_URL` | `http://localhost:8000` |

---

## 6. Backend API

| Method | Endpoint | Auth | Body | Returns |
|---|---|---|---|---|
| GET | `/api/health` | none | | `{"status":"ok"}` |
| POST | `/api/auth/email-code` | none | `{email}` | `{required, resend_seconds, expires_minutes}`; `required: false` when SMTP is not set up. `409` if email exists, `429` with `Retry-After` after too many codes, `503` if the email service fails |
| POST | `/api/auth/register` | none | `{full_name, email, password, role, code}` | `201` `{access_token, token_type, user}`; `409` if email exists; `400` if the code is wrong or no longer works (`code` is ignored when SMTP is not set up) |
| POST | `/api/auth/forgot-password` | none | `{email}` | like `email-code`; `404` if there is no such account, `503` without SMTP |
| POST | `/api/auth/forgot-password/verify` | none | `{email, code}` | `{reset_token}` (15 minutes, works once); `400` if the code is wrong or no longer works |
| POST | `/api/auth/forgot-password/reset` | none | `{reset_token, new_password}` | `{role}`; ends every login of the account and its login lock. `400` if the token expired or was used |
| GET | `/api/auth/google/start` | none | `?role&page&site` | redirect to Google |
| GET | `/api/auth/google/callback` | none | from Google | sets the login cookie and opens the login page: `?google=ok&page=…` plays the login animation and goes on, `?google=<problem>` explains what went wrong |
| POST | `/api/auth/login` | none | `{email, password}` | `200` `{access_token, token_type, user}`; `401` on bad credentials; `429` with `Retry-After` after too many wrong passwords; `409` with `detail.keep_token` while the account waits to be deleted, `403` after that |
| GET | `/api/auth/me` | `Authorization: Bearer <token>` | | `200` user; `401` if token missing, invalid or expired |

| GET | `/api/profile` | Bearer | | `{user, preferences}`; `preferences` is `null` until onboarding |
| PATCH | `/api/profile` | Bearer | `{full_name}` | user |
| POST / DELETE | `/api/profile/photo` | Bearer (traveller) | form field `file` with one photo (JPG, PNG or WebP, up to 8 MB) | user with `photo`; the old file is deleted |
| PUT | `/api/profile/preferences` | Bearer | `{home_city, interests[], travel_style, default_travelers, language}` | preferences (create or replace) |
| POST | `/api/profile/password` | Bearer | `{current_password, new_password}` | `{access_token}` for this browser; every other login ends. `400` if the current password is wrong |
| POST | `/api/profile/delete/code` | Bearer (traveller) | | emails a code, answer like `email-code` |
| POST | `/api/profile/delete/verify` | Bearer (traveller) | `{code}` | `{delete_token}` (15 minutes); nothing is deleted yet |
| POST | `/api/profile/delete` | Bearer (traveller) | `{delete_token}` | `{closes_at}`: 10 days from now; every login ends |
| POST | `/api/auth/keep/offer`, `/api/auth/keep/code` | none | `{keep_token}` (from logging in, 15 minutes) | `{keep_token, email, closes_at}` / emails a code |
| POST | `/api/auth/keep` | none | `{keep_token, code}` | like `login`: the account is kept and logged in; `403` once it is deleted |
| POST | `/api/bookings/{id}/cancel` | Bearer (traveller) | optional `{reason}` | booking; cancelled at once while it waits for an answer, otherwise `cancellation.status` is `open` until the partner answers |
| POST | `/api/partners/bookings/{id}/cancellation` | Bearer (partner) | `{approve, reply}` | booking; `reply` is required to refuse |
| GET | `/api/trips/{id}/plan/changes` | Bearer (traveller) | | `[{kind, text}]` that got worse since the plan was made |
| POST | `/api/trips/{id}/plan/keep` | Bearer (traveller) | | `204`; the plan stays and the changes are not shown again |
| GET | `/api/notifications` | Bearer (traveller) | | `{items[20], unread}`; also closes requests nobody answered in time |
| POST | `/api/notifications/read?up_to={id}` | Bearer (traveller) | | `204` |
| GET | `/api/trips` | Bearer | | the user's trips, by start date |
| POST | `/api/trips` | Bearer | trip | `201` trip |
| GET / PUT / DELETE | `/api/trips/{id}` | Bearer | trip (PUT) | trip / trip / `204`; `404` if missing **or another user's** |
| POST | `/api/trips/{id}/plan` | Bearer | optional `{vehicle, departure_time "HH:MM", travel_style}` | `{sources, warnings, settings, routes[], recommended_route_id, recommendation_reason, budget, weather[], itinerary[], tips[]}`; also saved as the trip's plan (replaces the old one); `404` if not the user's trip |
| GET | `/api/trips/plan-usage` | Bearer | | `{limit, left}` plans today; both `null` when there is no limit |
| GET | `/api/trips/{id}/plan` | Bearer | | the saved plan + `options`; `404` if none yet |
| POST | `/api/chat` | Bearer | `{message, history[], voice}` (history = the last reply's `history`) | `{reply, history[], actions[], usage}`; action `trip_created` has `trip_id`. `429` when today's messages are used up; `503` if the LLM is down or has no key (then the message does not count) |
| GET | `/api/chat/usage` | Bearer | | `{limit, left}` for today; both `null` without a limit |
| GET | `/api/destinations` | none | | the 16 destinations in `catalog.py` |
| GET | `/api/weather/{slug}` | none | | `{name, current, daily[7]}` from Open-Meteo; `502` if it is down and nothing is cached |
| POST | `/api/partners/images` | Bearer | form field with one photo (JPG, PNG or WebP, up to 8 MB) | `201`; the photo is re-encoded and its EXIF data removed |
| GET / POST | `/api/partners/businesses` | Bearer | business (POST) | the user's businesses with services / `201` business |
| PUT | `/api/partners/businesses/{id}` | Bearer | business | business; `404` if not the owner's |
| POST | `/api/partners/businesses/{id}/services` | Bearer | service | `201` service |
| PUT / DELETE | `/api/partners/services/{id}` | Bearer | service (PUT) | service / `204` |
| POST | `/api/partners/services/{id}/blocks` | Bearer | `{start_date, end_date}` | `201` blocked days |
| DELETE | `/api/partners/blocks/{id}` | Bearer | | `204` |
| GET | `/api/partners/businesses/{id}/bookings` | Bearer | | booking requests for the business |
| POST | `/api/partners/bookings/{id}/reply` | Bearer | accept or decline, with an optional message | booking; `409` if the dates are full |
| GET / POST | `/api/bookings` | Bearer | booking request (POST) | the traveller's bookings / `201` booking |
| POST | `/api/bookings/{id}/cancel` | Bearer | | booking |
| PUT | `/api/bookings/{id}/review` | Bearer (traveller) | `{rating 1–5, comment}` | booking with `review_rating`; `409` until the booking is accepted and has started. Saying it again updates the review |
| GET | `/api/trips/{id}/nearby` | Bearer (traveller) | | `{stops[{slug, name, dates, groups{stay, food, experience}}], google: on/off/error, has_dates}` |
| GET | `/api/places/partners/{id}` | Bearer | optional `?start&end&guests` | partner details, services with a `quote` for those dates, `rating`, `reviews[]`, `my_bookings[]`; `404` if paused or not approved (the owner may still preview) |
| GET | `/api/places/google/{place_id}` | Bearer | | Google place details; `404` without a Maps key, `502` if Google fails |
| GET | `/api/places/photo` | none (signed) | `?ref&sig` | `302` to the Google photo; `404` if the signature is wrong |
| GET | `/api/partners/businesses/{id}/reviews` | Bearer (partner) | | reviews of the partner's business, newest first |
| GET | `/api/news/alerts` | Bearer | `?destinations=kandy,ella&hours=72` | `{alerts[], other_alerts[], window_hours, updated_at, sources[{name, ok}]}`; reads the feeds again if the last read is over 15 minutes old |

- `user` = `{id, full_name, email, created_at}`
- Trip body: `{title, start_city, destinations[] (ordered slugs, 1–12), start_date, end_date, travelers (1–50),
  budget_lkr, interests[], transport (private_vehicle | public_transport | train | mixed), status (draft | planned), notes}`.
  At most 60 days; slugs and interests are checked against `catalog.py`. Duplicates are removed.
- Upcoming / active / past is **not stored**: the frontend works it out from the dates (`tripPhase` in `lib/travel.js`).
- Emails are stored lowercase. New passwords need 8–72 characters with an uppercase and a
  lowercase letter (`NewPassword` in `schemas.py`, `lib/password.js`). Older passwords still work for logging in.
- JWT payload: `sub` (user id as a string), `iat`, `exp`.

**Data model:**
- `users(id, full_name, email UNIQUE, hashed_password, created_at)`
- `user_preferences(user_id PK→users, home_city, interests JSON, travel_style, default_travelers, language, updated_at)`.
  A separate table so `create_all` could add it to an existing database without a migration.
- `trips(id, user_id→users, title, start_city, destinations JSON, start_date, end_date, travelers, budget_lkr,
  interests JSON, transport, status, notes, created_at, updated_at)`
- `partner_businesses` (→users), `partner_services` (→businesses; price, unit, capacity, quantity),
  `partner_blocks` (→services; closed days), `partner_bookings` (→businesses, services, users, trips;
  pending | accepted | declined | cancelled) and `partner_recommendations` (which trips a service was
  put in). All new tables, so `create_all` adds them without a migration.
- `news_items(id, url UNIQUE, title, source, published_at, excerpt, relevant, category, severity,
  destinations JSON, nationwide, advice, classified_by gemini|rules, created_at)`: every news story read, kept 7 days.
- `partner_reviews(id, business_id→businesses, traveller_id→users, booking_id UNIQUE→bookings, rating 1–5,
  comment, created_at, updated_at)`: one review per booking, so only real customers rate, once each.

---

## 7. Frontend

### 7.1 Routes

| Path | Page | Notes |
|---|---|---|
| `/` | `Landing.jsx` | Sections have ids `home`, `explore`, `planner`, `features`, `about`, `contact` (navbar anchors) |
| `/login` | `Login.jsx` | Redirects to the page the user came from, or `/dashboard` |
| `/signup` | `Signup.jsx` | `/register` redirects here |
| `/onboarding` | `Onboarding.jsx` | After sign up. "Skip for now" saves default preferences |
| `/dashboard` | `dashboard/Overview.jsx` | All `/dashboard/*` pages share `DashboardLayout`, which sends users without preferences to `/onboarding` |
| `/dashboard/trips` | `dashboard/Trips.jsx` | Tabs: Upcoming (incl. active), Drafts, Past |
| `/dashboard/trips/new` | `dashboard/TripForm.jsx` | `?to=<slug>` pre-selects a place (used by "Plan a trip here") |
| `/dashboard/trips/:id` | `dashboard/TripDetail.jsx` | Route, weather per stop (within 7 days), budget, AI placeholder |
| `/dashboard/trips/:id/edit` | `dashboard/TripForm.jsx` | Same form, loads the trip |
| `/dashboard/profile` | `dashboard/Profile.jsx` | |
| `/partners` | `partners/PartnerLanding.jsx` | Public. Not linked from the main site yet |
| `/partners/join` | `partners/PartnerJoin.jsx` | Account, then 6 steps; answers survive a refresh in the same tab |
| `/partners/dashboard` | `partners/PartnerOverview.jsx` | Also `/services`, `/bookings` and `/business`; all share `PartnerLayout` |

Signed-in routes are wrapped in `ProtectedRoute` (logged-out users go to `/login`) and `ProfileProvider`.
| `/error/:code` | | An error page by its number |
| `*` | | The 404 page |

### 7.2 Auth flow

- `AuthContext` stores the user. On page load it restores the session by calling `/api/auth/me`
  when a token is saved.
- The token is in the cookie `jp_token`, which has no end date: all tabs share it and closing the browser deletes it.
  The backend ignores the cookie and reads the `Authorization` header. See `tokenStore` in `src/lib/api.js`.
- API errors are turned into readable messages (FastAPI validation lists are joined).

### 7.3 Design system (`src/index.css`)

The look is **light glassmorphism** over real travel photography, based on the design reference
image (`Journey Planner UI Showcase.png`, kept locally).

- **Colours:** `brand-*` emerald scale (primary `brand-600` `#059669`), teal accents, text colours
  `ink` / `ink-soft` / `ink-muted`, and `deep` (`#082f2c`) for the footer.
- **Fonts:** Plus Jakarta Sans (UI), Caveat (`font-script`, for handwritten captions only).
- **Glass classes:** `.glass` (standard panel), `.glass-strong` (more opaque, used over busy photos),
  `.glass-dark` (chips over photos). Keep the number of stacked glass layers low.
- **Helpers:** `.container-page`, `.eyebrow`, `.section-title`, `.section-lead`, `animate-fade-up`,
  `animate-page`, and `<Reveal>` for entrance animations.
- **Motion:** every animation is switched off under `prefers-reduced-motion`.
- **Icons:** Lucide only; no emojis as UI icons.

### 7.4 Auth page sizing (important)

The login and sign-up cards are sized by **viewport height**, so the full card fits on every screen
without scrolling. Everything lives in `.auth-shell` / `.auth-card` in `index.css`:

- **Desktop (≥1024px):** card height = `100svh − 2 × --pad`, capped at `54rem`. Card width =
  height × `1.6`, capped at `84rem`. Form spacing (`--field-h`, `--gap`, `--block-gap`,
  `--title-size`) scales with `vh` through `clamp()`.
- **Sign up** passes `dense` to `AuthLayout` (`.auth-dense`), which uses a slightly tighter rhythm
  because it has more fields.
- **Very short windows:** at ≤640px height the logo row is hidden on sign up, and at ≤600px height
  the "OR" divider collapses.
- **Mobile / tablet (<1024px):** the photo panel is **hidden on purpose**, so the form comes first.
  Spacing is fixed and the page may scroll.
- **Verified with no scroll and no clipping** at 1920×960, 1536×730, 1440×760, 1366×625, 1280×657,
  1280×577, 1280×540 and 1024×700 (browser viewport sizes, which matter for 13" laptops with 125–150%
  Windows scaling).

To make the cards bigger or smaller, change `1.6` (width ratio) or `54rem` (max height) in `.auth-card`.

### 7.5 Images

All photos are real Sri Lankan photographs from **Wikimedia Commons** (CC BY, CC BY-SA, CC0 or FAL),
saved in `public/images/` and compressed (cards 900px wide, hero 2200px). Each file's author and
licence is listed in `public/images/CREDITS.md`, which the footer links to. **Keep the credits when
adding or replacing photos.** Unsplash was not used because its site blocks automated downloads.

| File | Used for |
|---|---|
| `hero-sigiriya.jpg` | Landing hero |
| `sigiriya.jpg`, `ella.jpg`, `kandy.jpg`, `galle.jpg`, `mirissa.jpg`, `nuwara-eliya.jpg` | Destination cards |
| `planner-coast.jpg` | AI planner section background |
| `login-ella-train.jpg` | Login photo panel (Nine Arch Bridge) |
| `signup-tea-hills.jpg` | Sign up photo panel (tea estate) |
| `partner-*.jpg` (8) | Partner landing page and category cards |

---

## 8. Key decisions

| Decision | Why |
|---|---|
| **bcrypt** for passwords, not MD5 (MD5 was asked for at first) | MD5 is fast and unsalted, so it can be cracked at billions of guesses per second. bcrypt is salted and deliberately slow. Switching means changing only `hash_password` / `verify_password` in `security.py`. |
| JWT in `localStorage` / `sessionStorage` | Simple to use with a separate SPA and API. An httpOnly cookie would be safer against XSS and is worth considering later. |
| `Base.metadata.create_all` on startup | Fine for the prototype. Move to Alembic before changing existing tables. |
| Frontend and backend are separate apps | Required by the project brief. They talk through `VITE_API_URL` and CORS. |
| Wikimedia Commons photos | Real photography was required, and Commons offers an official API with clear licences. |
| Google login runs on the server (`routers/google_auth.py`) | The client secret never reaches the browser, and no login token is ever in an address. |
| The first Google login removes the password of an account whose email was never checked | Someone else could have made that account with the owner's address. "Forgot password" sets a new one. |
| A login token holds a mark made from the password hash | Changing the password ends every earlier login, also a stolen one, without a list of tokens or a new column. |
| No made-up stats | The hero shows the proposal's targets (70%, ±5%, live alerts) instead of invented user counts. |
| Footer contact details | The project Gmail address. There is no phone number: add a real one in `Footer.jsx` if there is one. |

---

## 9. Conventions

- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/), for example
  `feat(frontend): …`, `fix(backend): …`, `chore: …`, `docs: …`.
- **No AI attribution in commits:** do not add `Co-Authored-By` trailers for AI tools. Commits are
  the owner's own.
- **Git repo uses SHA-256:** the GitHub repo
  (`harithainduwara05/Yathra-AI-Powered-Travel-Planner`, branch `main`) was created with the
  **SHA-256 object format**. A fresh `git init` (SHA-1) **cannot push** to it ("the receiving end does
  not support this repository's hash algorithm"). Clone it, or use `git init --object-format=sha256`.
  You need Git 2.42 or newer.
- **Secrets:** only in `backend/.env`. Never commit any `.env`; keep the `.env.example` files current.
- **Styling:** use the design-system classes and tokens in `index.css` and the `ui/` components
  instead of one-off styles. Keep all three pages visually consistent.
- **Docs:** update this README (status, work log and any changed section) after every task.

---

## 10. Known issues and gotchas

- New partner businesses go live without review until there is an admin page.
- A login lasts one day (`ACCESS_TOKEN_EXPIRE_MINUTES`) or until the browser closes, and is not renewed while someone
  is active. When it ends, the user is sent to the login page and back to the same page after, but text typed in an
  open form is lost. Closing one tab does not log out. A browser set to "continue where you left off" may keep the login.
- The login limit uses the address of the connection. Behind a reverse proxy, start uvicorn with `--proxy-headers` and
  `--forwarded-allow-ips`, or all visitors count as one address.
- Chat messages and trip plans have a daily limit per account, but one person can still open several accounts.
- Editing a trip drops its plan, also when no plans are left that day (the form warns first).
- Two plans for the same trip at the same moment: the second one to finish can get a 500 (the first is saved).
  One login at a time makes this rare, but two tabs of the same browser can still do it.
- The jobs in `app/jobs.py` run inside the one backend process, so nothing is closed or checked while it is stopped.
  They catch up after a start.
- `closed_days` counts for the first day only: a vehicle hire cannot start on a closed day but may run over one.
- The trip page shows the cost with partner prices, but the LLM writes its tips before partners are
  matched, so a tip may still quote the average-based estimate (for example "205,330 exceeds your budget"
  while the cost card says 180,300).
- On the current Google key, the Places API returns no photos (the `photos` field is empty even in
  Place Details), so Google places show a category icon instead. The photo code works as soon as
  Google sends photos. Each Google photo shown costs a Place Photos call.
- News alerts depend on three RSS feeds; if a site changes or blocks its feed, that source drops out
  (the trip page says which source could not be reached). The AI sorting can still be wrong: every
  alert links to the original story. Alerts are today's news, so for a trip weeks away they say to
  check again closer to the date. Saved plans are not re-planned when news changes.
- The 15-minute news refresh and the Gemini back-off are kept per server process, in memory.
- Check Google's Maps Platform terms before production: Google results are kept in memory for
  30 minutes, and Google cards must keep the "Google Maps" label.
- Partners are matched around stops only, not along the road between them, and only near the 16
  destinations in `catalog.py`.
- Partner photos are on the local disk, and photos uploaded but never saved are not cleaned up.

- YATHRA AI voice input uses the browser's Web Speech API: Chrome and Edge only (the mic is hidden
  elsewhere), it sends audio to the browser vendor's speech service, and Sinhala read-aloud needs a
  Sinhala voice installed (Singlish and English are read with an English voice).
- YATHRA AI has no live visitor numbers: "popular now" answers come from season, rain and holiday
  data plus the LLM's general knowledge.
- The route map uses the public OpenStreetMap tile server, which is fine for development but not
  for heavy production traffic. The "Open in Google Maps" link cannot force "avoid highways", so
  for the scenic route the traveller must pick that option in Google Maps.
- **Windows PowerShell 5.1 breaks UTF-8 files** if you edit them with `Get-Content` / `Set-Content`
  (for example `…` becomes `â€¦`). Use an editor or `[IO.File]` with UTF-8 instead.
- **Git Bash path conversion:** when running Node scripts from Git Bash, arguments like `/login`
  are rewritten to Windows paths. Prefix the command with `MSYS_NO_PATHCONV=1`.
- `httpx2` is needed only for FastAPI's `TestClient` (tests). It is not in `requirements.txt`.
- The landing page planner form does not generate anything yet. It sends users to `/signup`, or to
  `/dashboard` when signed in.
- Weather warnings only check the **first stop** of the next trip on the overview (the trip page checks
  every stop). Open-Meteo forecasts 7 days ahead, so trips further away show no forecast yet.
- The budget hint (LKR per person per day: budget 8,000, comfort 20,000, luxury 50,000 in
  `TRAVEL_STYLES`) is a rough guess, not real prices. Replace it when `price_plan()` exists.
- The language preference is saved but the UI is English only.
- Only 6 of the 16 destinations have photos; the others show a gradient (`PlaceImage`).

---

## 11. Work log

Newest first. Add an entry after every task: what changed, which files, and how it was verified.

### 2027-01-02: Deleting an account logs out at once
- **New order:** code from the email, then a popup that explains the 10 days with "Keep my account" and "Delete my
  account". Deleting ends every login and opens the login page. (`DeleteAccount.jsx`, `ui/Popup.jsx`)
- **Logging in during the 10 days** (password or Google) gives no login but asks whether to keep the account. Another code
  brings it back and logs in. (`KeepAccount.jsx`, `/api/auth/keep`)
- **After 10 days** the right password or Google account gets "Your account has been deleted."; a wrong password gets
  the usual answer. The row in `users` and all its data stay, with `account_closures.status = 'terminated'`.
- Replaces the first version of 2027-01-01, in which people stayed logged in during the 10 days. An account that was
  already waiting then is logged out and gets the same question.
- **Privacy Policy** says that trip details may be used to train the cost model, without name, email, phone, notes or
  messages. Nothing does this yet (`train.py` reads only its CSV file): keep to that list when it is built.
- **Verified:** 142 backend tests, headless Chrome for the whole flow at desktop and phone size with emails captured, not
  sent. The Google part was tested with a made-up answer from Google.

### 2027-01-01: Profile pictures, partner overview fixed
- **Profile picture:** travellers add, change or remove one on the profile page. It shows in the top bar and menu, on the
  profile, on the partner's booking cards and next to reviews; without one the initials stay. The server makes a 400 px
  square without hidden data and keeps one file per user. (`app/profile_photos.py`, table `user_photos`,
  `ui/Avatar.jsx`, `dashboard/ProfilePhoto.jsx`) Partners cannot add one yet: their bar shows the business.
- **Partner overview** crashed after the cancelling work of the same day (a missing import in `PartnerOverview.jsx`).
  Fixed, and `npm run lint` now fails on names that do not exist (`no-undef`).
- **Verified:** 140 backend tests (new: `test_profile_photo.py`), lint, build, headless Chrome on both sides.

### 2027-01-01: Cancelling, deadlines, closing accounts, plan warnings
- **Cancelling a booking:** at once while the partner has not answered. Once accepted, the traveller asks, and the booking
  (and the room) stays until the partner agrees. Refusing needs a reason. Both sides get emails. (table
  `booking_cancellations`, `BookingCard.jsx`)
- **Time to answer:** 48 hours, 24 when the trip is in 2 days, 12 when it is tomorrow, 3 when it is today
  (`booking_news.reply_by`). Both sides see it. Then the server cancels the request and tells the traveller.
- **Jobs** (`app/jobs.py`): work the server does by itself every 5 minutes, started with the app.
- **Closing an account** (`app/closing.py`, table `account_closures`): a code from the email starts 10 days in which
  everything works and another code stops it. Then `status` becomes `terminated` and no login works (password, Google,
  reset). Nothing is removed from the tables: deleting for good is for the admin panel. New profile page with tabs.
- **One login at a time** (table `login_sessions`): a new login ends the one before, which says why. For both roles.
- **Plan warnings** (`app/plan_watch.py`, table `plan_changes`): bell, email and a box on the trip page when heavy rain is
  newly expected (trips within 7 days) or serious news appears (within 3 days). "Make a new plan" uses one of the 10.
- **Editing a trip** warns that the saved plan will be removed, and says how many plans are left.
- **Day in Sri Lanka** is used everywhere on the server; between 00:00 and 05:30 it used the day before.
- **Checks on input:** names need two letters (any language) and no digits or symbols; booking phone numbers 7 to 15
  digits; a blank trip title becomes "My trip".
- **robots.txt, sitemap.xml and a link preview** (`images/share.jpg`) for WhatsApp, Facebook and X.
- **Phones:** the YATHRA AI van no longer covers the last buttons of a page.
- **Verified:** 136 backend tests and headless Chrome for the whole flow on both sides, with emails captured, not sent.
  Not tested: real emails, the link preview in WhatsApp itself, the new tables on a real PostgreSQL.

### 2027-01-01: Booking answers, security headers
- **Booking answers:** when a partner accepts or declines, the traveller gets an email and a notification under the new
  bell, and sees "Booking confirmed" or "Not accepted" with the reason. Declining needs a reason (three ready ones in
  `BookingCard.jsx`). Requests with no answer before the start date become `expired` ("No reply"); this happens when
  either side looks at bookings. (`app/booking_news.py`, `routers/notifications.py`, new table `notifications`)
- **Notices are sent in the background** (`mailer.send_notice`), so mail problems never stop an answer. Partner emails can
  use it too.
- **Footer** shows the real email address; the made-up phone number is gone. Privacy Policy updated.
- **Security headers** in `deploy/setup-server.sh` (no framing by other sites, no content guessing, HTTPS only). They must
  be added once by hand on a server that is already set up.
- **Verified:** all backend tests (new: `test_booking_answers.py`); the whole flow as traveller and partner in headless
  Chrome with emails captured, not sent. The nginx headers were not tested.

### 2027-01-01: Slow AI no longer stops the site, 10 trip plans a day
- **Database connections** are given back while waiting for AI, maps, weather or news (`release()` in `app/database.py`).
  Before, each waiting request kept one of the 15. When the news feeds are being read, others use the stored stories.
- **AI has its own 60 threads** (`AI_AT_ONCE`, `app/ai_pool.py`), apart from the 40 for the other pages. More people wait
  in line, first come first served; only after 90 seconds without a turn are they asked to try again. After 10 seconds
  the plan and the chat say that they are still working.
- **A crowd no longer locks the server up:** at most 30 requests use the database at once and the rest wait without a
  thread (`get_db()` in `app/database.py`). Before, 150 people at once ended in connection timeouts.
- **10 trip plans per user per day** (`PLAN_DAILY_LIMIT`, new table `plan_usage`, `GET /api/trips/plan-usage`). The trip
  page says how many are left from 3 down, and switches the plan and fix buttons off at 0. Failed plans do not count.
- **Verified:** 105 backend tests (new: `test_ai_load.py`). Local server with AI answers of 8 seconds: 45 chats at once
  all answered in under 10 seconds (pages 0.2 s), 150 at once all answered within 25 seconds (pages 0.5 s). Plan warnings
  at 3, 2, 1 and 0 and the waiting texts in headless Chrome at phone size. Not measured on the live server or against
  Gemini's own rate limit.

### 2027-01-01: Smaller downloads
- **Photos** are now WebP in several widths and the browser picks the one that fits (`components/ui/Photo.jsx`). Photos
  behind a blur use the smallest, and phones no longer load the login photo panel they never show. The JPGs stay as the
  originals: after adding one, run `frontend/scripts/make_photos.py`.
- **Server:** nginx now compresses JavaScript, CSS and API answers (`/etc/nginx/conf.d/yathra-gzip.conf`, also written by
  `deploy/setup-server.sh`): 609 KB became 169 KB on the live site.
- **Verified:** downloads and looks compared in headless Chrome, phone and desktop; lint and build clean.

### 2027-01-01: Login animation after Google too
- **Google login now ends on the login page** (`?google=ok`), which plays the same logo animation as a password login and
  then opens the dashboard. New people read "Welcome", others "Welcome back". (`routers/google_auth.py`, `pages/Login.jsx`)
- **Verified:** 93 backend tests; traveller, partner (phone size), returning user and reduced motion in headless Chrome
  with a stand-in for Google; lint and build clean.

### 2027-01-01: Continue with Google
- **Added** Google login for travellers and partners (`app/google_login.py`, `routers/google_auth.py`, table `email_proofs`).
  New people get an account; an email that already has one opens that account, if it is of the same type.
- **Accounts from before emails were checked** lose their old password at the first Google login and are asked to
  continue with Google once more.
- **Verified:** 93 backend tests (8 new); the whole flow in headless Chrome with a stand-in for Google; the real Google
  accepted the client ID, secret and both redirect addresses; lint and build clean.
  **Not tested:** a real Google account, the live server.

### 2027-01-01: Forgot password, stronger passwords, terms and privacy pages
- **Forgot password** for travellers and partners: email, code, new password (`pages/ForgotPassword.jsx`, `routers/auth.py`).
  It uses the sign-up code rules; a code only works for what it was sent for.
- **Changing or resetting a password ends every other login** (`security.py`). Logins from before this version also end,
  so everyone logs in once more after the deploy.
- **New passwords** need 8 characters, an uppercase and a lowercase letter, with a live checklist in every form.
- **Added** `/terms` and `/privacy` (`pages/Legal.jsx`), linked from both sign-up forms and the footer.
- **Verified:** 85 backend tests (8 new); both reset flows, the profile page, sign-up and the legal pages in headless
  Chrome (desktop and phone) with a stand-in for the email service; lint and build clean.
- **Known problem, not fixed:** asking for the same trip's plan twice at the same moment gives one `500`.

### 2027-01-01: Email code when signing up
- **Added** a 6-digit code by email before an account is made, for travellers and partners (`app/email_codes.py`,
  `app/mailer.py`, `components/EmailCode.jsx`). The account is created only after the code is right. Accounts that
  already exist are not affected.
- **Rules:** a code works for 10 minutes and 5 tries, and only the newest one counts. A new one can be sent after 60 seconds;
  at most 5 per email and 20 per address an hour. Only a keyed hash is stored (new table `email_codes`).
- **Off until set up:** without `SMTP_HOST` accounts are made at once, as before, and the backend logs a warning at startup.
- **Verified:** 77 backend tests (9 new); both sign-up flows in headless Chrome with a stand-in for the email service;
  lint and build clean. With the YATHRA Gmail account and local PostgreSQL, a real code was sent and accepted.
  **Not tested:** sending from the live server.

### 2027-01-01: CI and automatic deploy to Oracle Cloud
- **Added** `.github/workflows/ci.yml` (backend tests, frontend lint and build; then deploy, for `main` only) and
  `deploy/` (see section 4.5). The production frontend calls the API on its own address, so nginx must pass `/api/` and
  `/uploads/` on unchanged; `setup-server.sh` writes that nginx site.
- **Verified:** 68 backend tests in a new virtual environment without `.env`; lint and build clean; `deploy.sh` in a
  simulated server folder: success, a backend that does not start (old version came back) and code that fails the check
  (nothing swapped). `setup-server.sh` ran on the real server; site, API and uploads answer over HTTPS.
  The first run on GitHub passed and deployed to the real server. **Not tested:** a rollback on the real server.

### 2026-12-31: Trips cannot be made in the past
- **Rule** (`app/dates.py`): a trip starts today or later, by the day in Sri Lanka. `POST` and `PUT /api/trips` answer
  `422`, the form does not offer past days, and YATHRA AI cannot estimate or save such a trip.
- **Trips that are over** keep their dates, so notes and titles can still be edited. They keep their plan but cannot be
  planned again (`409`). A trip under way can be made longer.
- `todayISO()` in the frontend is now the day in Sri Lanka too, not the visitor's own.
- **Verified:** 68 backend tests (6 new); form and an old trip in headless Chrome; lint and build clean. The new line
  in the AI prompt was not tried with the real Gemini.

### 2026-12-31: Login lock, daily chat limit, one-day login that ends with the browser
- **Login:** 5 wrong passwords lock an account for that address for 15 minutes (20 over all accounts from one address).
  The owner can still log in from elsewhere. **Chat:** 14 messages per user per day; the panel shows how many are left.
  Both are in `app/limits.py`, set in `.env`, and counted in the new tables `login_attempts` and `chat_usage`.
- **Session:** tokens last a day and live in a session cookie instead of `localStorage`. The "Remember me" box is gone,
  and logins saved by earlier versions are removed, so everyone logs in once more.
- **Verified:** 62 backend tests (10 new, including 16 chat messages at once); in headless Chrome with a stand-in for
  the AI: reload, a second tab, closing and reopening the browser, the chat limit and the login lock; lint and build
  clean. Not run against PostgreSQL or the real Gemini.

### 2026-12-31: Error pages (404, 500, 502, 503, 504, no connection)
- **Look:** someone walks home at night in a thunderstorm, under an umbrella, shaking their head at the thought
  "404 not found" (or the other error). All drawn live in `components/errors/`, no new package: `walker.js` (the
  walk), `figure.js` (the 3D person in a WebGL2 shader, lit by the lamps and lightning), `world.js` (sky, trees,
  road, lightning, splashes), `glass.js` (shadow, reflection, rain, drops on the glass), `RainScene.jsx` (runs it).
- **Pages:** `ErrorPage.jsx`, texts in `codes.js`. Unknown addresses show 404 (they used to open the home page), and so
  does a trip that does not exist. `ErrorBoundary.jsx` shows 500 when a page crashes. A `5xx` or no answer while
  loading the login, profile or partner businesses shows its page with "Try again"; other errors stay in place.
  See any of them at `/error/404`, `/error/502`, `/error/0`...
- **Good to know:** the first visit prepares the shader for 8 to 16 seconds on Intel HD 620 (under a second later, it is
  cached), so a still picture (`rain-wide.webp`, `rain-tall.webp`) shows first. Retake those if the scene changes.
  With "reduce motion" on, or without WebGL2, it stays still. There is no pause button.
- **Smooth walk:** the standing foot is fixed to the road and the hips follow a smooth wave (they used to jerk at every
  step). `RainScene.jsx` lowers the sharpness, never the speed, until the graphics chip keeps up; at full load it
  stalled for 0.2 seconds about once a second, which looked like jumping. The person walks upright (`lean` and `nod` in `pose()`).
- **Verified:** headless Chrome, desktop and mobile: every error above, "Try again" recovering, crash, reduced motion;
  a steady 48 frames a second on Intel HD 620 (the most that machine gave an empty page too). Not tried on a real phone, Safari or Firefox.

### 2026-12-31: Closed days cannot be booked, expired logins are handled
- **Closed days:** `POST /api/bookings` answers `409` with the weekday when the business is closed. One rule,
  `open_on` in `availability.py`, is now used by bookings, the place panel, the planner and the chat; vehicle hire
  ignored closed days everywhere before. The place panel says "Closed on Mondays" instead of "Not free".
  Places to stay take guests every day.
- **Expired login:** any `401` on a signed-in request clears the token (`lib/api.js`) and `AuthContext` logs the
  user out; `ProtectedRoute` opens the right login page (traveller or partner) with a notice, and logging in returns
  to the same page. A server that is down on page load no longer deletes the saved login.
- **Verified:** 52 backend tests (3 new); in headless Chrome: expiry while using a trip, on page load, login back
  to the trip, and a normal logout without the notice; `oxlint` and `vite build` clean.

### 2026-12-31: Impossible trip warning and interactive trip plan
- **Backend:** new `planner/feasibility.py` (see "Trip feasibility" in section 1), used by `service.py`, `ai.py`,
  the chat's `estimate_trip` and `GET /api/trips/{id}/plan`. Before, four far places in one day (29 hours of
  driving) gave a plan with no warning and "within budget".
- **Fixed on the way:** the last stop could be reached and left for home on the same day although earlier days
  were free; the fallback router gave Jaffna → Colombo 11.6 h but Colombo → Jaffna 7.4 h.
- **Frontend:** the plan comes first on the trip page: warning with one-click fixes, four summary numbers, then tabs
  (day by day, route, cost, partners, good to know). Pick a day to see its drives, things to do and partners,
  with the map zoomed to that day. Cost can be shown per person. `TripPlan.jsx` was split into `dashboard/plan/`.
  The trip page no longer runs off the screen on phones.
- **Verified:** 49 backend tests (11 new); plan, day change, cost and a one-click fix in headless Chrome on a
  scratch database, at desktop and phone width, with no page errors; `oxlint` and `vite build` clean. Run without
  Google and Gemini keys, so the new Gemini prompt lines are not tested with the real model.

### 2026-12-26: Live alerts page
- **Frontend:** `pages/dashboard/Alerts.jsx` at `/dashboard/alerts`: alerts for all of Sri Lanka or one
  coming trip, severity counts, "Where the news comes from" (read, sort, keep) and each source's status.
  "Live alerts" moved from the menu's "Coming soon" list to a real link.
- **Backend:** a request that arrives while the feeds are being read now waits for that read instead of
  showing the old source status; when every feed fails (network blip) they are read again after 2
  minutes, not 15.
- **Verified:** 38 backend tests (1 new); menu and page screenshots in headless Edge with no page
  errors; `oxlint` and `vite build` clean.

### 2026-12-26: Live travel alerts from Sri Lankan news
- **Backend:** `app/news.py` (RSS reader, Gemini sorting with checked output, keyword-rule fallback with
  back-off and later re-sorting), `news_items` table, `routers/news.py` (`GET /api/news/alerts`);
  `planner/service.py` and `planner/ai.py` give alerts to the planner (tips, warnings for serious ones,
  also in the no-key planner); `get_travel_alerts` tool in `assistant.py`.
- **Frontend:** `lib/news.js` (`useTravelAlerts`, icons, severity styles), `components/news/TravelAlerts.jsx`;
  "Travel alerts" on the trip page, "In the news" in the overview's Trip alerts card (replaces the
  "coming in a later phase" note).
- **Verified:** 37 backend unit tests (8 new, no network); a live read of the three feeds (59 stories,
  sorted by Gemini; on 26 December the rules wrongly flagged tsunami-anniversary stories, now skipped);
  the chat tool and `GET /api/news/alerts` on the local PostgreSQL; a re-planned trip whose Gemini tips
  mention the Kandy landslide warning; screenshots of the trip page and overview in headless Edge with
  no page errors. `oxlint` and `vite build` clean.

### 2026-12-26: Places near your stops, place details, reviews and partner prices on the trip page
- **Backend:** `partner_reviews` table and `app/reviews.py` (Bayesian rating); rating added to partner
  ranking (`planner/partners.py`) and to YATHRA AI's `find_partners`; `planner/places.py` (nearby list,
  partners first then Google); `planner/google_places.py` (Places API New, signed photo redirect,
  30-minute memory cache); `routers/explore.py` (place details, Google details, photo);
  `GET /api/trips/{id}/nearby`; `PUT /api/bookings/{id}/review`; partner `rating` and reviews endpoint.
- **Frontend:** `components/places/` (NearbyPlaces, PlaceCard, PlaceDrawer, PartnerPlace, ReviewForm,
  Stars, PlaceBits), `lib/places.js`; trip page shows the cost with partner prices and the partners in
  the plan; new `/dashboard/bookings` page and "Bookings" in the menu; "Guest reviews" card on the
  partner overview.
- **Seed:** `seed_demo_partners.py` adds 4 demo guests ("… Demo") with 8 past stays and reviews, plus one
  unrated past stay for `traveller@example.com`. It also runs on a database seeded earlier.
- **Verified:** 29 backend unit tests (14 new); an API run-through on the local PostgreSQL with the live
  Google key (trip Colombo → Kandy → Ella: plan 205,330 → 180,300 with partner prices, Google fills
  Kandy, Google details load); screenshots in headless Edge of the plan, nearby list, both detail panels,
  bookings, phone width and the partner overview, with no page errors. `oxlint` and `vite build` clean.
  **Not tested:** sending a booking request and posting a review through the browser (both are covered
  by unit tests and the API).

### 2026-12-23: Demo partner seeded on the local PostgreSQL database
- Pulled the partner portal (PR #1), installed the new packages (`python-multipart`, `pillow`) and ran
  `python seed_demo_partners.py` against the local PostgreSQL database. No code changed.
- Result: 5 "(Demo)" businesses, 4 booking requests, `partner@example.com` and `traveller@example.com`
  (password `Test@1234`). This is the first time bookings ran on PostgreSQL rather than SQLite.

### 2026-12-22: Partner navigation and responsive layout
- Added For Partners to both main menus and adjusted contrast, glass panels, dashboard tabs,
  booking filters and service actions across phone and desktop sizes.
- Checked partner login, dashboard sections and the first two onboarding steps in Chromium
  with a separate SQLite demo database. Frontend lint and build passed.

### 2026-12-22: Partner site and partner matching
- **Site:** `/partners` landing page, join steps (service, details, location, price, photos, review) and a
  dashboard (overview, bookings, services, business) in the existing design system.
- **Backend:** 5 `partner_*` tables, `/api/partners/*`, `/api/bookings`, photo upload, and matching in
  `planner/partners.py` used by the trip planner and YATHRA AI chat. Changing a trip's budget or
  interests now drops its saved plan too. New packages: `python-multipart`, `pillow`.
- Travellers and partners share one account. Partners must accept a request; payment is made directly.
- **Verified:** 11 unit tests; an HTTP run-through on SQLite; the join steps and dashboard in a browser
  at 1366 px and 375 px; `vite build` and `oxlint` clean. **Not tested:** a live Gemini chat calling
  `find_partners`, and bookings on PostgreSQL.

### 2026-12-22: Saved trip plans
- `POST /api/trips/{id}/plan` now stores the result in the new `trip_plans` table and
  `GET /api/trips/{id}/plan` returns it, so the plan (and the vehicle/time chosen) is back after a
  refresh (`TripPlan.jsx` loads it on open). Editing the trip's route, dates, travellers or
  transport drops the saved plan; other edits (title, notes) keep it.
- A first "journey mode" (live GPS on the map with turn-by-turn directions) was built and then
  removed at the owner's request, to be redesigned later. The `journeys` table it created
  (with a row or two from testing) may still be in local databases; nothing uses it now.
- **Verified:** plan → reload → same plan (API and in headless Chrome after a page reload); notes
  edit keeps it, route edit drops it; `vite build` and `oxlint` clean.

### 2026-12-21: "Your journey begins" login animation
- After a successful login (only then), in about 2.9 s: the logo hops off the card and drops to
  the middle; the form fields scatter, rotate and blur away and the card tips back in 3D; the logo
  grows and spins 360° as a thick 3D tile while its dashed route "travels" and the pin lands;
  green floods out from the centre with "Welcome back, {name}! Your journey begins…"; then the
  logo zooms into the pin and fades to reveal the overview, which loads underneath.
- `components/LoginIntro.jsx` (Web Animations API; navigate and finish are tied to the animations'
  `finished`, not timers), `context/LoginIntroContext.jsx` (provider above the router so it keeps
  playing across the page change) + `context/loginIntro.js` (context and `useLoginIntro`),
  `pages/Login.jsx` (plays it, then navigates), `AuthLayout.jsx` (`exiting` prop, class hooks),
  `index.css` (`.auth-exit` break-apart keyframes), `lib/logo.js` (logo path data shared with
  `Logo.jsx`, whose mark now has `data-logo-mark`). Skipped with "reduce motion".
- **Verified:** logged in as `kasun@example.com` with puppeteer-core in headless Chrome, animations
  slowed 10× through DevTools, frames checked from 0 to 3.1 s; ends on `/dashboard`. `vite build`
  and `oxlint` clean.

### 2026-12-20: Header width matches the page content
- The dashboard top bar and the landing navbar were `max-w-7xl` with only outer padding, so they
  stuck out about 32 px on each side past the content. Both now sit inside `container-page`, the
  same box as the page sections, so their edges line up with the cards and hero text.
- Files: `components/dashboard/DashboardLayout.jsx`, `components/Navbar.jsx` (mobile menu too).
- **Verified:** before/after screenshots at 1440 px with headless Chrome (dashboard as
  `kasun@example.com`, and the landing page); `vite build` and `oxlint` clean.

### 2026-12-20: New YATHRA logo mark (start point → route → pin)
- Replaced the palm-tree icon with a simple trip mark: a start point, a dashed route and a
  destination pin, in white on the same green gradient tile. (A first "Y-road and sun" design was
  dropped: it did not read as a trip.)
- `src/components/Logo.jsx` draws it as inline SVG (`LogoMark`, exported for reuse);
  `public/favicon.svg` is the same drawing. Used everywhere `<Logo />` is (navbar, footer, auth
  pages, onboarding, dashboard).
- **Verified:** rendered at 160/64/40/16 px on light and dark backgrounds with headless Chrome;
  `vite build` and `oxlint` clean.

### 2026-12-20: Sparkles icon removed everywhere
- The three-star `Sparkles` / `WandSparkles` icons are gone from the whole app. YATHRA AI places
  (chat avatar and welcome card, menu item, "AI trip plan" header, AI badges and the planner card
  on the landing page) now use the left-facing `Van`, matching the launcher. Others: Recommended →
  `BadgeCheck`, Interests → `Heart`, Your first adventure → `Compass`, onboarding → `TreePalm`,
  Generate Itinerary → `Route`, Features → `LayoutGrid`, feature/step cards → `CalendarDays`, `Map`.
- Files: `ChatPanel.jsx`, `DashboardLayout.jsx`, `TripPlan.jsx`, `Overview.jsx`, `TripDetail.jsx`,
  `Landing.jsx`, `Onboarding.jsx`.
- **Verified:** no `Sparkles` left in `src`; `vite build` and `oxlint` clean.

### 2026-12-20: Van launcher for YATHRA AI
- The corner button is now `components/assistant/VanLauncher.jsx`: just a van (Lucide `Van`,
  flipped to face left, no pill or frame) with "YATHRA AI" beside it. Click: it revs, races off to the left with speed lines, then the
  chat panel opens. Closing the chat drives it back in from the right. Opening from the profile
  menu just hides it. With "reduce motion" on, it skips the animation and opens at once.
- Keyframes `van-leave`, `van-arrive`, `van-idle`, `speed-line` added to `src/index.css` (`@theme`).
- **Verified:** `vite build` (keyframes in the CSS output) and `oxlint` clean. Not yet checked in
  a browser.

### 2026-12-20: YATHRA AI moved into a slide-in side panel
- The chat is no longer a separate page: `components/assistant/ChatPanel.jsx` slides in from the
  right over any dashboard page (full screen on phones), opened by the "Ask YATHRA AI" button in
  the corner or the profile menu, closed with X or Escape. It lives in `DashboardLayout`, so the
  conversation stays while you move between pages (e.g. after opening a saved trip).
- Layout: header (avatar, status: ready / thinking / listening, read-aloud, new chat, close),
  welcome card with suggestion list, grouped bubbles with times and "Listen", typing dots,
  "Saved to My trips" card, composer with mic, send and voice language.
- Removed `pages/dashboard/Assistant.jsx` and the `/dashboard/assistant` route.
- **Verified:** `vite build` and `oxlint` clean. Not yet checked in a browser.

### 2026-12-20: YATHRA AI chat assistant (text and voice)
- **Backend:** `app/assistant.py` + `app/routers/chat.py` (`POST /api/chat`). The LLM talks; facts
  come from tools via function calling: `list_destinations` (tags, highlights, usual rain chance,
  holiday peak), `get_weather`, `estimate_trip` (full planner pipeline with `use_ai=False`, so the
  cost is from `budget_model.pkl`), `list_my_trips`, `create_trip` (only after the user says yes).
  The system prompt makes it "YATHRA AI" and never name the underlying model; it replies in the
  user's language (English, Sinhala, Singlish, Tamil). History is kept by the client, cleaned
  and size-limited on the server; up to 6 tool rounds per turn; 429/5xx retried. `plan_trip` got
  a `use_ai` flag; the planner's user-facing warning now says "YATHRA AI", not the model name.
- **Frontend:** `pages/dashboard/Assistant.jsx` at `/dashboard/assistant`: chat with suggestions,
  small safe markdown renderer, "Saved to My trips" card linking to the new trip, mic input with
  the Web Speech API (English or Sinhala), read-aloud replies (auto after a voice question, or
  toggle), chat kept in sessionStorage. "YATHRA AI" added to the menu and a floating "Ask YATHRA
  AI" button on other dashboard pages. Trip plan source pill shows "YATHRA AI" instead of the
  model name. `api.chat` added.
- **Verified:** each tool called directly; 3-turn Singlish chat as `kasun@example.com` (identity
  answer, estimate with cost model + weather, saved trip 7 with correct fields after a fix to the
  budget field, then trip 7 deleted); `POST /api/chat` over HTTP on the running server; `vite build`
  and `oxlint` clean. Not yet checked: the page and voice in a real browser.

### 2026-12-20: Route map on the AI trip plan
- **Backend:** `routing.py` decodes Google's route polyline (`decode_polyline`, `route_path`);
  each route in `POST /api/trips/{id}/plan` now has `path` ([lat, lon] list, thinned to 1,500
  points), `path_source` (`road` or `straight`) and `points` (start + stops with coordinates).
  Without a Google key, or if the polyline is bad, the path is straight lines between stops.
  The raw `polyline` string is no longer sent (response 131 KB → 63 KB on a 4-stop trip).
- **Frontend:** new `components/dashboard/RouteMap.jsx` (Leaflet + OpenStreetMap, no key): the
  selected route in green with numbered stops, the other options as grey dashed lines, and an
  "Open in Google Maps" link for turn-by-turn directions. Route cards in `TripPlan.jsx` are now
  clickable to choose which route the map shows. `leaflet` added; the map is lazy-loaded.
- **Verified:** decoder matches Google's sample; plan on Colombo → Sigiriya → Trincomalee → Ella
  returned road paths for both routes; straight-line and bad-polyline fallbacks; `vite build`
  and `oxlint` clean. Not yet checked: the map in a browser.

### 2026-12-20: Gemini model switched to `gemini-3.5-flash-lite`
- **Cause:** every plan fell back to the mock ("Gemini could not be reached"). The key was valid,
  but Google returned 404: `gemini-2.5-flash` is no longer available to new users.
- **Fix:** `GEMINI_MODEL=gemini-3.5-flash-lite` (Google's suggested replacement) in `backend/.env`,
  `.env.example` and the default in `app/config.py`; README env table updated.
- **Verified:** direct API call returns JSON; `plan_trip` on a Colombo → Kandy → Nuwara Eliya trip
  returned `sources.ai = "gemini"` with no warnings. `gemini-3.5-flash` and `gemini-flash-latest`
  answered 503 (high demand) at the time, so the lite model is also the more reliable choice.

### 2026-12-20: Weather 502 fix (Open-Meteo timeouts)
- **Cause:** Open-Meteo sometimes stalls past the old 8 s timeout, so `GET /api/weather/{slug}`
  returned 502 when nothing was cached yet.
- **Fix:** `app/routers/places.py` now fetches through `_fetch_json` (15 s timeout, one retry);
  `app/planner/weather.py` timeout raised to 15 s (it still falls back to climate data).
- **Also:** local `backend/.env` now sets `BUDGET_MODEL_DIR` to the `buget _predicter` folder
  (the folder, not the `.pkl` path; the code appends `artifacts/budget_model.pkl`).
- **Verified:** `get_weather("kandy")` and `get_weather("colombo")` return current weather and
  7 days; the settings resolve the model file and it exists.

### 2026-12-20: Trip planner pipeline with the cost model (mock APIs until keys are added)
- **Backend:** new `app/planner/` package and `POST /api/trips/{id}/plan`. Builds up to 3 route
  options, gets weather per stop and day, predicts transport cost with `budget_model.pkl` (all 23
  inputs derived from route, dates and a vehicle profile), adds stay/food/activities, then Gemini
  (or the mock planner) picks the route and writes the day plan. New settings in `config.py`,
  `.env` and `.env.example`; `lightgbm`, `pandas`, `numpy` added to `requirements.txt`.
- **Frontend:** `components/dashboard/TripPlan.jsx` replaces the "Coming in phase 2" card on the
  trip page: vehicle and departure choice, route comparison, predicted cost vs budget, day-by-day
  plan with rain warnings, tips, and the cost model's inputs. `api.planTrip` added.
- **Verified:** pipeline run on sample trips (1–14 days, 1–20 travellers, bus and vehicle); fake keys
  fall back to mock with warnings; endpoint called through FastAPI's TestClient as
  `kasun@example.com` (200, bad time 422, unknown trip 404); `vite build` clean. Not yet checked:
  real Gemini/Google keys, and the new card in a browser.

### 2026-12-20: Traveller dashboard, phase 1 (no AI yet)
- **Backend:** `catalog.py` (16 destinations with coordinates, allowed values), `UserPreferences` and
  `Trip` models, and routers `profile.py`, `trips.py`, `places.py` (destinations + Open-Meteo weather,
  standard library only, so no new dependency).
- **Frontend:** onboarding after sign up; `DashboardLayout` (glass sidebar, mobile bottom nav);
  Overview, My trips, 3-step trip form (create/edit, drafts), trip detail, profile. New shared pieces:
  `lib/travel.js`, `ProfileContext`, `ui/Field.jsx`, `ui/States.jsx`, `components/dashboard/*`.
  Removed the old placeholder `pages/Dashboard.jsx`. Sign up now goes to `/onboarding`.
- **Verified:** API smoke test on SQLite (validation, owner-only 404, password change, live weather);
  `npm run lint` and `npm run build` clean; headless Edge run of sign up → onboarding → plan trip →
  draft → overview → trips → profile at 1440×900 and 390×844 with no console errors. The test
  users were deleted afterwards.

### 2026-12-20: Dummy account seed script
- Added `backend/seed_dummy_users.py`, which creates 4 test users (password `Test@1234`) and skips
  existing emails. Documented in section 4.2.
- Found that `localhost:5432` refused connections: the PostgreSQL 19 service (port 5432) was stopped,
  and only PostgreSQL 18 (port 5433) was running. Starting the service needs an admin shell.
- The owner then pointed `DATABASE_URL` at PostgreSQL 18 (port 5433). The script was run there:
  4 users created, and logging in as `kasun@example.com` through `/api/auth/login` succeeded.

### 2026-12-18: AI architecture designed (no code yet)
- Chose a hybrid design: one Gemini planner with tool agents (weather, route, places, safety, budget)
  and a re-plan monitor, instead of four separate LLM agents. See "Planned AI architecture" in
  section 1 and the diagram page linked there.
- No source files changed.

### 2026-12-18: README rewritten as the project handbook
- This file now records status, structure, API, design system, decisions, conventions, gotchas and
  this log, so later contributors and AI assistants can pick up the work.

### 2026-12-18: Pushed to GitHub (5 commits)
- Initialised git with the SHA-256 object format to match the GitHub repo, and pushed 5
  conventional commits to `main`: chore (init), feat(backend), feat(frontend) design system,
  feat(frontend) landing, feat(frontend) auth pages.
- Rewrote the commits to remove AI co-author trailers at the owner's request, then force-pushed.
  Code unchanged.
- Root `.gitignore` excludes `.env`, `node_modules`, `.venv`, `dist`, `.github/modernize/`, the
  proposal PDF and the design reference PNG.

### 2026-12-18: Bug fix in `backend/app/routers/auth.py`
- Line 1 read `APPfrom fastapi import …` (a stray edit), which caused a syntax error so the API could
  not start. Fixed, and register, login and `/me` were smoke-tested.

### 2026-12-18: Renamed the app to YATHRA
- New wordmark logo (`Logo.jsx`), page title and meta description, footer, landing copy, API title
  ("YATHRA API") and README.
- Kept the headings "Plan Your Perfect Journey…" and "Start Your Journey" (ordinary copy, not the
  brand), and kept the database name `journey_planner`.

### 2026-12-18: Auth cards sized by viewport height
- Replaced the fixed size steps with fluid sizing: the card fills about 93% of the viewport height,
  its width follows its height (×1.6), and the form spacing scales with `vh`. Sign up uses the
  `dense` rhythm. The photo panel shows on desktop only.
- Files: `index.css` (`.auth-shell`, `.auth-card`), `AuthLayout.jsx`, `ui/Input.jsx`, `Login.jsx`,
  `Signup.jsx`.
- Verified with headless Edge (playwright-core) at 9 desktop and 2 mobile viewports: no page scroll
  and no clipped content on desktop.

### 2026-12-18: Premium glassmorphism redesign (Landing, Login, Sign up)
- Followed the design reference image: light glass UI, emerald and teal accents, real Sri Lanka
  photos, Lucide icons.
- Built the reusable components (Button, Input, GlassCard, Navbar, Footer, DestinationCard,
  AuthLayout, Reveal).
- Landing sections: hero, popular destinations (6), AI planner preview, features (6), how it works
  (3 steps), footer.
- Login: show/hide password, remember me, forgot password (notice), Google (notice).
  Sign up: validation, terms checkbox, Google (notice).
- Verified: build and lint clean, no console errors or broken images, responsive at desktop, tablet
  and mobile, and an end-to-end sign up, login and logout run against the API.

### 2026-12-18: Initial scaffold
- React + Vite + Tailwind frontend and FastAPI + SQLAlchemy + PostgreSQL backend, kept separate.
- JWT auth (register, login, me) with bcrypt hashing; secrets in `.env`, with `.env.example` committed.
