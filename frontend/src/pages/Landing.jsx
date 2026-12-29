import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ScoreRing from '../components/ScoreRing';
import {
  HiOutlineDocumentText,
  HiOutlineChatAlt2,
  HiOutlineChartBar,
  HiOutlineShieldCheck,
  HiOutlineLightningBolt,
  HiOutlineAcademicCap,
  HiOutlineCheckCircle,
  HiOutlineSparkles,
  HiOutlineArrowRight,
} from 'react-icons/hi';

const FEATURES = [
  {
    icon: <HiOutlineDocumentText className="w-7 h-7" />,
    title: '5-Factor ATS Analyzer',
    desc: 'Score resumes on keyword match, formatting, sections, action verbs, and length/density — then re-score your edits live.',
  },
  {
    icon: <HiOutlineSparkles className="w-7 h-7" />,
    title: 'AI Enhancer & Cover Letters',
    desc: 'Generate side-by-side bullet improvements and role-specific cover letters saved right alongside every resume analysis.',
  },
  {
    icon: <HiOutlineChatAlt2 className="w-7 h-7" />,
    title: 'Resume-Tailored Mock Interviews',
    desc: 'Practice technical, behavioral, or mixed interviews — even grounded directly in gaps from your analyzed resume.',
  },
  {
    icon: <HiOutlineChartBar className="w-7 h-7" />,
    title: 'Career Readiness Analytics',
    desc: 'Track ATS & interview score trends, recurring missing keywords, 5-axis skill radar, and prioritized weak areas.',
  },
  {
    icon: <HiOutlineShieldCheck className="w-7 h-7" />,
    title: 'Always-On Smart Fallback',
    desc: 'Uses live AI models when configured and automatically falls back to deterministic heuristic analysis so you are never blocked.',
  },
  {
    icon: <HiOutlineAcademicCap className="w-7 h-7" />,
    title: 'Role & Level Personalization',
    desc: 'Tailored prep for Frontend, Backend, Full Stack, Data Science, DevOps, Mobile, UI/UX, and Product Manager tracks.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Upload Resume & Job Description',
    desc: 'Drag and drop your PDF resume alongside any target role description to get instant 5-factor ATS scoring.',
  },
  {
    step: '02',
    title: 'Enhance, Re-Score & Write Cover Letter',
    desc: 'Apply improved bullets, paste edits to watch your score delta jump, and generate a tailored cover letter.',
  },
  {
    step: '03',
    title: 'Interview & Track Readiness',
    desc: 'Run voice-enabled mock interviews targeted to your gaps and monitor your growth in unified analytics.',
  },
];

export default function Landing() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="bg-slate-50">
      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-primary-900 to-indigo-900 text-white">
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, rgba(96,165,250,0.45) 0%, transparent 45%), radial-gradient(circle at 80% 70%, rgba(74,222,128,0.28) 0%, transparent 40%)',
          }}
        />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-24 relative">
          <div className="grid lg:grid-cols-12 gap-12 items-center">
            {/* Copy */}
            <div className="lg:col-span-7 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 mb-5 px-3.5 py-1.5 bg-white/10 border border-white/15 rounded-full text-xs sm:text-sm font-medium text-blue-100 backdrop-blur-sm">
                <HiOutlineLightningBolt className="w-4 h-4 text-emerald-400" />
                AI-Powered Analysis with Smart Fallback Scoring
              </div>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-tight mb-6">
                Build a Job-Winning Resume &amp;{' '}
                <span className="text-blue-300">Ace Every Interview</span>
              </h1>
              <p className="text-base sm:text-lg text-slate-200 mb-8 max-w-2xl mx-auto lg:mx-0 leading-relaxed">
                Score your resume against real job descriptions, test edits live with instant re-scoring, practice resume-tailored mock interviews, and track your career readiness in one workspace.
              </p>
              <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start">
                {isAuthenticated ? (
                  <Link
                    to="/dashboard"
                    className="inline-flex items-center justify-center gap-2 bg-white text-primary-800 font-bold py-3.5 px-7 rounded-xl hover:bg-blue-50 transition-all shadow-lg text-base"
                  >
                    Go to Dashboard
                    <HiOutlineArrowRight className="w-5 h-5" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="inline-flex items-center justify-center gap-2 bg-white text-primary-800 font-bold py-3.5 px-7 rounded-xl hover:bg-blue-50 transition-all shadow-lg text-base"
                    >
                      Get Started Free
                      <HiOutlineArrowRight className="w-5 h-5" />
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center justify-center border border-white/30 text-white font-semibold py-3.5 px-7 rounded-xl hover:bg-white/10 transition-all text-base"
                    >
                      Sign In
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-10 grid grid-cols-3 gap-4 max-w-md mx-auto lg:mx-0 text-center lg:text-left">
                <div>
                  <div className="text-2xl font-bold text-white">5-Factor</div>
                  <div className="text-xs text-slate-300">ATS Engine</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-white">8 Roles</div>
                  <div className="text-xs text-slate-300">Tailored Prep</div>
                </div>
                <div>
                  <div className="text-2xl font-bold text-white">5-Axis</div>
                  <div className="text-xs text-slate-300">Interview Rubric</div>
                </div>
              </div>
            </div>

            {/* Product Preview Card */}
            <div className="lg:col-span-5" aria-hidden="true">
              <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-white/20 p-6 space-y-5 max-w-md mx-auto">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-primary-700 uppercase tracking-wide">
                      Sample Analysis
                    </p>
                    <p className="text-sm font-bold text-slate-900">Senior_Frontend_Resume.pdf</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
                    +14 after edits
                  </span>
                </div>

                <div className="flex items-center justify-around py-2 bg-slate-50 rounded-xl border border-slate-100">
                  <ScoreRing score={86} size={96} suffix="%" label="ATS Score" />
                  <ScoreRing score={82} size={82} suffix="%" label="Interview" />
                </div>

                <div className="space-y-2 text-xs">
                  {[
                    { label: 'Keyword Match', val: 88, color: 'bg-emerald-500' },
                    { label: 'Formatting & Readability', val: 92, color: 'bg-blue-500' },
                    { label: 'Action Verbs & Impact', val: 76, color: 'bg-indigo-500' },
                  ].map((m) => (
                    <div key={m.label}>
                      <div className="flex justify-between mb-1 font-medium text-slate-700">
                        <span>{m.label}</span>
                        <span>{m.val}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div className={`h-full rounded-full ${m.color}`} style={{ width: `${m.val}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['React', 'TypeScript', 'REST APIs', 'Testing', 'CI/CD'].map((kw) => (
                    <span
                      key={kw}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-medium"
                    >
                      <HiOutlineCheckCircle className="w-3 h-3" />
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-3">
              Everything You Need to <span className="gradient-text">Land Your Next Role</span>
            </h2>
            <p className="text-base sm:text-lg text-slate-600 max-w-2xl mx-auto">
              From your first resume scan to your final mock interview, every workflow feeds into one measurable readiness score.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="card hover:shadow-md hover:border-primary-200 transition-all duration-200"
              >
                <div className="w-12 h-12 bg-primary-100 text-primary-700 rounded-xl flex items-center justify-center mb-4">
                  {f.icon}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">{f.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 bg-white border-y border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-14">
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-900 mb-3">How It Works</h2>
            <p className="text-base sm:text-lg text-slate-600">Three focused steps to stronger applications</p>
          </div>

          <div className="grid md:grid-cols-3 gap-10">
            {STEPS.map((item) => (
              <div key={item.step} className="text-center">
                <div className="w-14 h-14 bg-primary-600 text-white rounded-2xl flex items-center justify-center mx-auto mb-5 text-lg font-bold shadow-sm">
                  {item.step}
                </div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">{item.title}</h3>
                <p className="text-sm text-slate-600 leading-relaxed max-w-xs mx-auto">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-gradient-to-r from-primary-700 to-indigo-700 text-white">
        <div className="max-w-4xl mx-auto text-center px-4">
          <h2 className="text-3xl font-bold mb-3">Ready to Sharpen Your Next Application?</h2>
          <p className="text-blue-100 mb-7 text-base sm:text-lg">
            Upload your resume, close keyword gaps, and walk into your interview prepared.
          </p>
          <Link
            to={isAuthenticated ? '/dashboard' : '/register'}
            className="inline-flex items-center gap-2 bg-white text-primary-800 font-bold py-3.5 px-9 rounded-xl hover:bg-blue-50 transition-all shadow-lg text-base"
          >
            {isAuthenticated ? 'Open Dashboard' : 'Start Free Today'}
            <HiOutlineArrowRight className="w-5 h-5" />
          </Link>
        </div>
      </section>
    </div>
  );
}
