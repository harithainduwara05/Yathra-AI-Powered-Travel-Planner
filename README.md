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

_Last updated: 2026-12-18_

| Area | Status |
|---|---|
| Landing page (`/`) | ✅ Done: hero, destinations, AI planner preview, features, how it works, footer |
| Login page (`/login`) | ✅ Done, connected to the backend |
| Sign up page (`/signup`) | ✅ Done, connected to the backend |
| Dashboard (`/dashboard`) | 🟡 Placeholder only: greets the signed-in user |
| Auth API (register, login, me) | ✅ Done: JWT plus bcrypt |
| Google sign-in | ⛔ UI only: shows a "not available yet" notice |
| Forgot password | ⛔ UI only: shows a "not available yet" notice |
| AI itinerary generation | ⛔ Not started (the planner form on the landing page is a preview) |
| Weather, news and maps APIs | ⛔ Not started |
| Partner (local business) portal | ⛔ Not started |
| Tests | ⛔ No automated test suite yet (manual and scripted smoke tests only) |
| Database migrations | ⛔ None: tables are created with `create_all` on startup |

**Suggested next steps:** the trip-planner form and dashboard, Alembic migrations, weather and maps
API integration, then the AI itinerary engine.

---

## 2. Tech stack

**Frontend** (`frontend/`)

| Package | Version | Purpose |
|---|---|---|
| React | 19.3 | UI |
| Vite | 8.4 | Dev server and build |
| Tailwind CSS | 4.3 (via `@tailwindcss/vite`) | Styling. v4 has no `tailwind.config.js`; the theme lives in `src/index.css` under `@theme` |
| React Router | 7.18 | Routing |
| lucide-react | 1.94 | Icons. Brand logos are not in Lucide, so they are in `BrandIcons.jsx` |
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
├── .gitignore                 ← ignores node_modules, .venv, dist, all .env files, local tooling
├── backend/
│   ├── .env.example           ← copy to .env (never commit .env)
│   ├── requirements.txt
│   └── app/
│       ├── main.py            ← FastAPI app, CORS, creates tables on startup, /api/health
│       ├── config.py          ← Settings read from .env (pydantic-settings)
│       ├── database.py        ← engine, SessionLocal, Base, get_db dependency
│       ├── models.py          ← SQLAlchemy models (User)
│       ├── schemas.py         ← Pydantic request and response models
│       ├── security.py        ← bcrypt hashing, JWT create/verify, get_current_user
│       └── routers/
│           └── auth.py        ← /api/auth/register, /login, /me
└── frontend/
    ├── .env.example           ← VITE_API_URL
    ├── index.html             ← fonts (Plus Jakarta Sans, Caveat), meta, title
    ├── vite.config.js
    ├── public/
    │   ├── favicon.svg
    │   └── images/            ← real Sri Lanka photos + CREDITS.md (licences)
    └── src/
        ├── main.jsx
        ├── App.jsx            ← routes and ScrollToTop
        ├── index.css          ← DESIGN SYSTEM: theme tokens, glass classes, auth sizing
        ├── lib/api.js         ← fetch wrapper, token storage (remember me)
        ├── context/AuthContext.jsx   ← user, login, register, logout, session restore
        ├── data/destinations.js      ← destination card content
        ├── components/
        │   ├── ui/Button.jsx         ← variants: primary | glass | outline | light; renders Link/a/button
        │   ├── ui/Input.jsx          ← labelled input with icon and password show/hide; Checkbox
        │   ├── ui/GlassCard.jsx      ← frosted surface (strong = more opaque)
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
            └── Dashboard.jsx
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
python -c "from fastapi.testclient import TestClient; from app.main import app; c=TestClient(app).__enter__(); print(c.post('/api/auth/register', json={'full_name':'T','email':'t@x.com','password':'secret123'}).status_code)"
```

---

## 5. Environment variables

**`backend/.env`** (secrets, never commit)

| Variable | Example | Notes |
|---|---|---|
| `DATABASE_URL` | `postgresql+psycopg://postgres:PASSWORD@localhost:5432/journey_planner` | SQLAlchemy URL (psycopg 3 driver) |
| `JWT_SECRET_KEY` | long random string | Signs tokens. Changing it logs everyone out |
| `JWT_ALGORITHM` | `HS256` | |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated list |

**`frontend/.env`** (public: only `VITE_*` values reach the browser, so never put secrets here)

| Variable | Example |
|---|---|
| `VITE_API_URL` | `http://localhost:8000` |

---

## 6. Backend API

| Method | Endpoint | Auth | Body | Returns |
|---|---|---|---|---|
| GET | `/api/health` | none | | `{"status":"ok"}` |
| POST | `/api/auth/register` | none | `{full_name, email, password}` | `201` `{access_token, token_type, user}`; `409` if email exists |
| POST | `/api/auth/login` | none | `{email, password}` | `200` `{access_token, token_type, user}`; `401` on bad credentials |
| GET | `/api/auth/me` | `Authorization: Bearer <token>` | | `200` user; `401` if token missing, invalid or expired |

- `user` = `{id, full_name, email, created_at}`
- Emails are stored lowercase. Passwords must be 8–72 characters (bcrypt only uses the first 72 bytes).
- JWT payload: `sub` (user id as a string), `iat`, `exp`.

**Data model:** `users(id, full_name, email UNIQUE, hashed_password, created_at)`

---

## 7. Frontend

### 7.1 Routes

| Path | Page | Notes |
|---|---|---|
| `/` | `Landing.jsx` | Sections have ids `home`, `explore`, `planner`, `features`, `about`, `contact` (navbar anchors) |
| `/login` | `Login.jsx` | Redirects to the page the user came from, or `/dashboard` |
| `/signup` | `Signup.jsx` | `/register` redirects here |
| `/dashboard` | `Dashboard.jsx` | Wrapped in `ProtectedRoute`; sends logged-out users to `/login` |
| `*` | | Redirects to `/` |

### 7.2 Auth flow

- `AuthContext` stores the user. On page load it restores the session by calling `/api/auth/me`
  when a token is saved.
- The token key is `jp_token`. With **Remember me** it goes in `localStorage`; without it, in
  `sessionStorage` (cleared when the browser closes). See `tokenStore` in `src/lib/api.js`.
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

---

## 8. Key decisions

| Decision | Why |
|---|---|
| **bcrypt** for passwords, not MD5 (MD5 was asked for at first) | MD5 is fast and unsalted, so it can be cracked at billions of guesses per second. bcrypt is salted and deliberately slow. Switching means changing only `hash_password` / `verify_password` in `security.py`. |
| JWT in `localStorage` / `sessionStorage` | Simple to use with a separate SPA and API. An httpOnly cookie would be safer against XSS and is worth considering later. |
| `Base.metadata.create_all` on startup | Fine for the prototype. Move to Alembic before changing existing tables. |
| Frontend and backend are separate apps | Required by the project brief. They talk through `VITE_API_URL` and CORS. |
| Wikimedia Commons photos | Real photography was required, and Commons offers an official API with clear licences. |
| Google sign-in and forgot password are UI only | Not built on the backend yet. They show an honest notice instead of pretending to work. |
| No made-up stats | The hero shows the proposal's targets (70%, ±5%, live alerts) instead of invented user counts. |
| Footer contact details | `hello@yathra.lk` and `+94 11 000 0000` are **placeholders**. Replace them with real ones. |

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

- **Windows PowerShell 5.1 breaks UTF-8 files** if you edit them with `Get-Content` / `Set-Content`
  (for example `…` becomes `â€¦`). Use an editor or `[IO.File]` with UTF-8 instead.
- **Git Bash path conversion:** when running Node scripts from Git Bash, arguments like `/login`
  are rewritten to Windows paths. Prefix the command with `MSYS_NO_PATHCONV=1`.
- `httpx2` is needed only for FastAPI's `TestClient` (tests). It is not in `requirements.txt`.
- The landing page planner form does not generate anything yet. It sends users to `/signup`, or to
  `/dashboard` when signed in.
- The dashboard is a placeholder.

---

## 11. Work log

Newest first. Add an entry after every task: what changed, which files, and how it was verified.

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
