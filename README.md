# 🚀 AI CareerForge — AI-Powered Career Platform

> All-in-one AI Career Preparation Platform: Resume Analyzer + Interview Simulator

## ✨ Features

### 📄 AI Resume Analyzer
- PDF resume upload & text extraction
- Job Description comparison
- ATS Score calculation (keyword matching + formatting analysis)
- Skill gap analysis
- AI-powered improvement suggestions (OpenAI GPT)
- Missing keywords identification
- Action verb & formatting checks

### 🎤 AI Interview Simulator
- Role-based question generation (Frontend, Backend, Data Science, etc.)
- Experience-level difficulty (Fresher / 1-2 years / Senior)
- Technical + HR question mix
- Timer-based answering
- AI-powered answer evaluation (accuracy, clarity, confidence)
- Score + detailed feedback per answer
- Interview history & progress tracking

### 📊 Analytics Dashboard
- ATS score trends over time
- Interview performance graphs
- Skill improvement tracking
- Weak area identification

## 🛠 Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React.js, Tailwind CSS, Chart.js, Vite |
| Backend | Node.js, Express.js |
| Database | MongoDB + Mongoose |
| AI | OpenAI GPT API |
| Auth | JWT + bcrypt |
| File Upload | Multer + pdf-parse |
| Deployment | Render / Vercel |

## 📁 Project Structure

```
ai-careerforge/
├── backend/
│   ├── config/         # DB connection
│   ├── controllers/    # Business logic
│   ├── middleware/      # Auth middleware
│   ├── models/          # Mongoose schemas
│   ├── routes/          # API routes
│   ├── utils/           # Helpers (OpenAI, PDF, ATS)
│   ├── uploads/         # Uploaded resumes
│   └── server.js        # Entry point
│
├── frontend/
│   ├── src/
│   │   ├── components/  # Reusable UI components
│   │   ├── context/     # Auth context
│   │   ├── pages/       # Page components
│   │   ├── services/    # API service layer
│   │   └── App.jsx      # Root component
│   └── index.html
│
└── README.md
```

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)
- OpenAI API Key

### Backend Setup
```bash
cd backend
npm install
# Create .env file (see .env.example)
npm run dev
```

### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

### Environment Variables (backend/.env)
```
PORT=5000
MONGODB_URI=mongodb://localhost:27017/ai-careerforge
JWT_SECRET=your-secret-key
OPENAI_API_KEY=sk-your-openai-key
```

## 📌 API Endpoints

### Auth
- `POST /api/auth/register` — Register user
- `POST /api/auth/login` — Login user
- `GET /api/auth/me` — Get current user

### Resume Analyzer
- `POST /api/resume/analyze` — Upload & analyze resume
- `GET /api/resume/history` — Get analysis history
- `GET /api/resume/:id` — Get specific analysis

### Interview Simulator
- `POST /api/interview/start` — Start interview session
- `POST /api/interview/evaluate` — Evaluate answer
- `GET /api/interview/history` — Get interview history
- `GET /api/interview/:id` — Get specific interview

## 📝 License
MIT
