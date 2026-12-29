# AI CareerForge

All-in-one AI career preparation platform combining an ATS **Resume Analyzer**, **AI Cover Letter Generator**, **Resume-Tailored Interview Simulator**, and unified **Career Readiness Analytics**.

---

## Features

### Resume Analyzer
- **In-memory PDF upload & parsing** (max 5 MB, `%PDF-` magic-byte validation, no resumes persisted to disk).
- **5-Factor ATS Scoring Engine** — weighted breakdown across Keyword Match (40%), Section Structure (20%, including Certifications), Action Verbs (15%), Formatting (15%), and Length & Density (10%).
- **AI-powered resume critique & phrasing improvements** (OpenAI JSON mode with automatic heuristic fallback).
- **Persisted AI Resume Enhancer** — cached improved summary, bullet rewrites, skills section, and tips (`regenerate` supported to refresh).
- **Live Re-Score Editor** — edit resume text and immediately recalculate ATS score delta and newly matched keywords.
- **AI Cover Letter Generator** — tailored cover letters (`professional`, `enthusiastic`, `concise`) persisted per analysis (up to 10 saved).
- **Paginated, searchable history** with score filtering, deletion, and **Markdown / JSON export** plus print-friendly report view.

### Interview Simulator
- **8 roles × 4 experience levels** (`Fresher`, `1-2 Years`, `3-5 Years`, `Senior (5+)`).
- **Customizable sessions** — 3–8 questions, focus mode (`mixed`, `technical`, `behavioral`).
- **Resume-Tailored Mock Interviews** — link a saved resume analysis so questions target actual resume content and skill gaps.
- **Live answering UX** — per-question timer, append-mode browser speech-to-text, word counter, and leave-page guard.
- **Multi-dimension AI evaluation** — scores for `accuracy`, `clarity`, `confidence`, `completeness`, and `depth` (0–10, zero-safe clamping), plus ideal answer points, improvement tips, and sample answer.
- **Resume in-progress sessions**, **end interview early**, and inspect full completed transcripts.

### Unified Career Analytics
- **Career Readiness Score** (0–100): `0.45 × avgAtsScore + 0.55 × avgInterviewScore` (falls back to whichever track exists).
- **Date range (`all`, `30d`, `90d`) & role filters** backed by MongoDB aggregation pipelines.
- **Trends & breakdowns**: ATS score and sub-score trends, interview trends, performance by role, 5-axis skill radar/bar averages, top missing/matched keywords, weak area identification with recommendations, and CSV export.

### Auth & Account Management
- Registration, login, current-user fetch, profile updates (`name`, `targetRole`, `experienceLevel`), password change, and logout.
- **Revocable JWT sessions** using a per-user `tokenVersion` integer — logout and password changes immediately invalidate prior tokens.
- Cross-tab auth synchronization and clean client-side 401 handling without losing login error feedback.

---

## Architecture & Data Flow

```text
Browser (React 18 + Vite + Tailwind + Chart.js)
   │  Axios (timeout, Bearer JWT, Vite /api proxy or VITE_API_URL)
   ▼
Express API (Helmet, strict CORS allowlist, trust proxy, scoped rate limits)
   │
   ├─► Auth (/api/auth)          ──► JWT (HS256 + tokenVersion) + bcryptjs
   ├─► Resume (/api/resume)      ──► Multer memoryStorage (%PDF- check)
   │                                  ├─► pdf-parse (Uint8Array, page cap)
   │                                  ├─► 5-Factor ATS Scorer
   │                                  └─► OpenAI (lazy init, XML tags, fallback)
   ├─► Interview (/api/interview)──► Role/level/focus validation ─► OpenAI / Bank
   ├─► Analytics (/api/analytics)──► MongoDB aggregation pipelines
   └─► Health (/api/health)      ──► DB readyState, uptime, aiConfigured
   │
   ▼
MongoDB (Atlas or local) via Mongoose (indexed schemas, graceful shutdown)
```

### AI Fallback Mode
When `OPENAI_API_KEY` is missing, set to a placeholder, invalid, or hits a transient failure/quota limit, the backend gracefully degrades to deterministic algorithmic/template fallbacks instead of crashing:
- Resume analysis still returns the full 5-factor ATS score, keywords, sections, action verbs, and rule-based suggestions.
- Resume improvement & cover letters synthesize structured output from saved analysis data.
- Interviews pull domain-specific questions from an 8-role question bank and record structured fallback evaluations.

Responses explicitly include `aiPowered` (`boolean`) and `usedFallback` (`boolean`) so the UI accurately displays live AI vs. fallback mode. `GET /api/health` also reports `aiConfigured`.

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React 18, Vite, Tailwind CSS, React Router v6, Chart.js, Axios, react-hot-toast, react-icons |
| Backend | Node.js, Express 4, Helmet, CORS, express-rate-limit |
| Database | MongoDB + Mongoose 8 |
| AI | OpenAI Node SDK (`gpt-4o-mini` by default, JSON mode) |
| Auth | JWT (`jsonwebtoken`, HS256 + `tokenVersion`) + `bcryptjs` |
| File Processing | Multer (`memoryStorage`) + `pdf-parse` |
| Deployment | Render (Backend Blueprint) + Vercel (Frontend SPA) |

---

## Project Structure

```text
ai-careerforge/
├── backend/
│   ├── config/          # MongoDB connection & lifecycle handling
│   ├── controllers/     # Auth, Resume, Interview, Analytics controllers
│   ├── middleware/      # JWT protection & session verification
│   ├── models/          # User, ResumeAnalysis, Interview Mongoose schemas
│   ├── routes/          # /api/auth, /api/resume, /api/interview, /api/analytics
│   ├── utils/           # ATS scorer, OpenAI service, PDF parser
│   ├── .env.example
│   ├── package.json
│   └── server.js        # App entry, security middleware, health check, shutdown
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/  # Reusable UI, ErrorBoundary, BrandMark, ScoreRing, Navbar, Footer
│   │   ├── context/     # AuthContext (session sync, AbortController, profile/password)
│   │   ├── pages/       # Landing, Auth, Dashboard, ResumeAnalyzer, InterviewSimulator, Analytics, Profile
│   │   ├── services/    # Axios API client & interceptors
│   │   ├── App.jsx      # Route definitions
│   │   ├── index.css    # Tailwind layers, accessibility & print styles
│   │   └── main.jsx
│   ├── .env.example
│   ├── vercel.json      # SPA client-route rewrites
│   ├── vite.config.js
│   └── package.json
├── .gitignore
├── render.yaml          # Render Blueprint for backend API
└── README.md
```

---

## Quick Start

### Prerequisites
- Node.js 18+ (tested on Node v24.11.1)
- MongoDB (local instance or MongoDB Atlas)
- OpenAI API key *(optional — fallback mode activates automatically without one)*

### 1. Backend Setup
```bash
cd backend
npm install
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
# Edit .env with MONGODB_URI and a strong JWT_SECRET (>= 32 random bytes)
npm run dev
```

Generate a strong `JWT_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 2. Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
npm run dev
```

The Vite dev server runs on `http://localhost:3000` and proxies `/api` requests to `http://localhost:5000`.

### Build for Production
```bash
cd frontend && npm run build
cd backend && npm start
```

---

## Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `PORT` | No | `5000` | HTTP server port |
| `NODE_ENV` | No | `development` | `development` or `production` (enforces stricter CORS / error behavior) |
| `MONGODB_URI` | **Yes** | — | MongoDB connection string (local or Atlas `mongodb+srv://`) |
| `JWT_SECRET` | **Yes** | — | Signing secret for HS256 JWTs (**use ≥ 32 random bytes**) |
| `FRONTEND_URL` | Prod | — | Comma-separated allowed CORS origin(s), e.g. `https://your-app.vercel.app` |
| `OPENAI_API_KEY` | No | — | OpenAI key; omit/placeholder enables heuristic fallback mode |
| `OPENAI_MODEL` | No | `gpt-4o-mini` | OpenAI chat model identifier |

### Frontend (`frontend/.env`)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `VITE_API_URL` | No | `/api` | Backend API base URL (e.g. `https://your-api.onrender.com/api` in production) |

---

## API Reference

### Response Envelopes
- **Success**: `{ "success": true, "data": ..., "pagination": { "page", "limit", "total", "pages" }, "message": "..." }`
  - Auth `/login` and `/register` return `{ "success": true, "token": "...", "user": { "id", "name", "email", "targetRole", "experienceLevel", "createdAt" } }`.
  - Auth `/me` and `/profile` return `{ "success": true, "user": { ... } }`.
- **Error**: `{ "success": false, "message": "...", "code": "..." }` (internal error details are never leaked on 500 responses).
- Single-resource payloads and list rows expose both `_id` and `id`.

### Health
| Method | Endpoint | Auth | Notes |
|--------|----------|------|-------|
| `GET` | `/api/health` | Public | Exempt from rate limiting. Returns `{ status: "ok"\|"degraded", db, uptimeSeconds, aiConfigured, timestamp }` (`200` when connected, `503` otherwise) |

### Auth (`/api/auth`)
| Method | Endpoint | Auth | Rate Limit | Notes |
|--------|----------|------|------------|-------|
| `POST` | `/api/auth/register` | Public | `authLimiter` | `{ name, email, password (≥8), targetRole?, experienceLevel? }` → `201` |
| `POST` | `/api/auth/login` | Public | `authLimiter` | `{ email, password }` → `200` |
| `GET` | `/api/auth/me` | Bearer | General | Uses `req.user` directly |
| `POST` | `/api/auth/logout` | Bearer | General | Increments `tokenVersion` to revoke existing tokens |
| `PATCH` | `/api/auth/profile` | Bearer | General | `{ name?, targetRole?, experienceLevel? }` |
| `PATCH` | `/api/auth/password` | Bearer | General | `{ currentPassword, newPassword }` → revokes old tokens, issues new token |

### Resume (`/api/resume`, Bearer required)
| Method | Endpoint | Rate Limit | Notes |
|--------|----------|------------|-------|
| `POST` | `/api/resume/analyze` | `aiLimiter` | Multipart `resume` (PDF ≤ 5 MB) + `jobDescription` (20–15,000 chars) → `201` |
| `GET` | `/api/resume/history` | General | Query: `page`, `limit`, `q`, `minScore`, `maxScore` → paginated summaries |
| `GET` | `/api/resume/:id` | General | Full analysis including `resumeText`, `jobDescription`, `improvedVersion`, `coverLetters` |
| `DELETE` | `/api/resume/:id` | General | Delete saved analysis (user-scoped) |
| `POST` | `/api/resume/improve` | `aiLimiter` | `{ analysisId, regenerate? }` — cached on document unless `regenerate: true` |
| `POST` | `/api/resume/:id/rescore` | General | `{ resumeText }` (50–50,000 chars) → returns `originalScore`, `newScore`, `delta`, breakdown, newly matched keywords |
| `POST` | `/api/resume/:id/cover-letter` | `aiLimiter` | `{ companyName, hiringManager?, tone? }` (`professional`\|`enthusiastic`\|`concise`) → `201`, keeps last 10 |
| `GET` | `/api/resume/:id/export` | General | Query: `format=md\|json` → attachment download with sanitized filename |

### Interview (`/api/interview`, Bearer required)
| Method | Endpoint | Rate Limit | Notes |
|--------|----------|------------|-------|
| `POST` | `/api/interview/start` | `aiLimiter` | `{ role, experienceLevel, questionCount=5 (3..8), focus='mixed' ('mixed'\|'technical'\|'behavioral'), resumeAnalysisId? }` → `201` |
| `POST` | `/api/interview/evaluate` | `aiLimiter` | `{ interviewId, questionId, answer (≥5 chars), timeSpent? }` — atomic update, `409` on duplicate submission |
| `POST` | `/api/interview/:id/finish` | General | Finalize an in-progress interview (`≥1` answered question) |
| `GET` | `/api/interview/history` | General | Query: `page`, `limit`, `role`, `status` → paginated summaries |
| `GET` | `/api/interview/:id` | General | Full interview session & question evaluations |
| `DELETE` | `/api/interview/:id` | General | Delete interview session (user-scoped) |
| `GET` | `/api/interview/analytics/summary` | General | Backward-compatible interview summary via MongoDB aggregation |

### Analytics (`/api/analytics`, Bearer required)
| Method | Endpoint | Notes |
|--------|----------|-------|
| `GET` | `/api/analytics/overview` | Query: `range=all\|30d\|90d`, `role=` → `careerReadinessScore`, resume/interview trends, keyword frequencies, 5-axis skill averages, `weakAreas` |

---

## Security Design

- **HTTP & Network**: `helmet` security headers, `trust proxy` enabled for accurate client IPs behind reverse proxies, strict comma-separated `FRONTEND_URL` CORS allowlist (fails closed in production), `1mb` JSON payload limit.
- **Scoped Rate Limiting**: `authLimiter` protects only `POST /api/auth/login` and `POST /api/auth/register` (so `GET /api/auth/me` never locks out active users), `aiLimiter` guards expensive AI endpoints, and `GET /api/health` is exempt.
- **Auth & Input Safety**: JWT pinned to `HS256` with server-side `tokenVersion` revocation; explicit string-type checks and email normalization prevent NoSQL operator injection and duplicate-case bugs; enum validation runs before any OpenAI call.
- **File Upload Privacy**: Multer `memoryStorage` + `%PDF-` magic-byte header check + `pdf-parse` page cap ensure spoofed uploads are rejected and user resumes never linger on disk.
- **Prompt-Injection Defense**: Untrusted resume, job description, and answer text are wrapped in XML delimiters with system instructions to treat them strictly as data; all AI JSON scores are validated and finite-clamped (`0..10` / `0..100`).
- **Centralized Error Handling**: JSON 404 handler for `/api/*`, structured handling for malformed JSON, `CastError`, `ValidationError`, duplicate-key `11000`, and Multer errors — never leaking stack traces or internal `error.message` values.
- **Operational Safety**: Startup env validation, awaited DB connection, indexed schemas, and graceful `SIGTERM`/`SIGINT` shutdown.

---

## Deployment

### Backend on Render
1. Push the repository to GitHub/GitLab.
2. In Render, choose **New → Blueprint** and select this repository — Render reads [`render.yaml`](./render.yaml).
3. Provide the unsynced secret/environment variables:
   - `MONGODB_URI` (MongoDB Atlas connection string with IP access configured)
   - `FRONTEND_URL` (your deployed Vercel URL, comma-separated if multiple)
   - `OPENAI_API_KEY` (optional; leave blank for fallback mode)
   - `JWT_SECRET` is auto-generated securely by Render.
4. Render monitors `/api/health` (`200` when MongoDB is connected, `503` if degraded).

### Frontend on Vercel
1. Import the repository into Vercel and set **Root Directory** to `frontend`.
2. Build command: `npm run build`, Output directory: `dist` (auto-detected for Vite).
3. Set environment variable `VITE_API_URL=https://<your-render-service>.onrender.com/api`.
4. [`frontend/vercel.json`](./frontend/vercel.json) provides SPA rewrites so direct navigation to `/dashboard`, `/resume-analyzer/:id`, `/interview/:id`, `/analytics`, and `/profile` resolves cleanly.
5. Add the resulting Vercel URL to `FRONTEND_URL` on Render.

---

## License

MIT
