import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { HiOutlineDocumentText, HiOutlineChatAlt2, HiOutlineChartBar, HiOutlineShieldCheck, HiOutlineLightningBolt, HiOutlineAcademicCap } from 'react-icons/hi';

export default function Landing() {
  const { isAuthenticated } = useAuth();

  const features = [
    {
      icon: <HiOutlineDocumentText className="w-8 h-8" />,
      title: 'AI Resume Analysis',
      desc: 'Upload your resume and get instant ATS score with keyword matching, formatting checks, and AI-powered improvement suggestions.',
    },
    {
      icon: <HiOutlineChatAlt2 className="w-8 h-8" />,
      title: 'Mock Interview Simulator',
      desc: 'Practice with AI-generated role-specific questions. Get scored on accuracy, clarity, and confidence with actionable feedback.',
    },
    {
      icon: <HiOutlineChartBar className="w-8 h-8" />,
      title: 'Performance Analytics',
      desc: 'Track your improvement over time with visual charts. Identify weak areas and monitor your career readiness progress.',
    },
    {
      icon: <HiOutlineShieldCheck className="w-8 h-8" />,
      title: 'ATS Score Engine',
      desc: 'Multi-factor scoring: keyword match, section structure, action verbs, formatting — just like real ATS systems.',
    },
    {
      icon: <HiOutlineLightningBolt className="w-8 h-8" />,
      title: 'Instant AI Feedback',
      desc: 'Powered by OpenAI GPT — get professional-grade resume reviews and interview evaluations in seconds.',
    },
    {
      icon: <HiOutlineAcademicCap className="w-8 h-8" />,
      title: 'Role-Based Training',
      desc: 'Questions tailored to your target role and experience level: Frontend, Backend, Data Science, DevOps, and more.',
    },
  ];

  return (
    <div className="min-h-screen">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-primary-600 via-primary-700 to-blue-900 text-white">
        <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48ZGVmcz48cGF0dGVybiBpZD0iZG90cyIgeDQ9IjAiIHk9IjAiIHdpZHRoPSIyMCIgaGVpZ2h0PSIyMCIgcGF0dGVyblVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PGNpcmNsZSBjeD0iMiIgY3k9IjIiIHI9IjEiIGZpbGw9InJnYmEoMjU1LDI1NSwyNTUsMC4xKSIvPjwvcGF0dGVybj48L2RlZnM+PHJlY3QgZmlsbD0idXJsKCNkb3RzKSIgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIvPjwvc3ZnPg==')] opacity-30"></div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-24 lg:py-32 relative">
          <div className="text-center max-w-4xl mx-auto">
            <div className="inline-block mb-4 px-4 py-1.5 bg-white/10 rounded-full text-sm font-medium backdrop-blur-sm">
              Powered by OpenAI GPT
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold leading-tight mb-6">
              Your AI Career
              <span className="block text-blue-300">Preparation Platform</span>
            </h1>
            <p className="text-lg sm:text-xl text-blue-100 mb-10 max-w-2xl mx-auto leading-relaxed">
              Analyze your resume against job descriptions, practice interviews with AI, and track your improvement — all in one powerful platform.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              {isAuthenticated ? (
                <Link to="/dashboard" className="bg-white text-primary-700 font-bold py-3.5 px-8 rounded-xl hover:bg-blue-50 transition-all shadow-lg hover:shadow-xl text-lg">
                  Go to Dashboard
                </Link>
              ) : (
                <>
                  <Link to="/register" className="bg-white text-primary-700 font-bold py-3.5 px-8 rounded-xl hover:bg-blue-50 transition-all shadow-lg hover:shadow-xl text-lg">
                    Start Free — Sign Up
                  </Link>
                  <Link to="/login" className="border-2 border-white/30 text-white font-semibold py-3.5 px-8 rounded-xl hover:bg-white/10 transition-all text-lg">
                    Login
                  </Link>
                </>
              )}
            </div>
          </div>

          {/* Stats */}
          <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-6 max-w-3xl mx-auto">
            {[
              { num: 'AI', label: 'Powered Analysis' },
              { num: '8+', label: 'Job Roles' },
              { num: '100%', label: 'Free to Use' },
              { num: 'GPT', label: 'Interview Coach' },
            ].map((stat) => (
              <div key={stat.label} className="text-center">
                <div className="text-2xl font-bold text-white">{stat.num}</div>
                <div className="text-sm text-blue-200">{stat.label}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-20 bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">
              Everything You Need to <span className="gradient-text">Land Your Dream Job</span>
            </h2>
            <p className="text-lg text-gray-500 max-w-2xl mx-auto">
              Stop guessing. Let AI analyze your resume, prepare you for interviews, and track your career readiness.
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((f) => (
              <div key={f.title} className="card hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
                <div className="w-14 h-14 bg-primary-100 text-primary-600 rounded-xl flex items-center justify-center mb-4">
                  {f.icon}
                </div>
                <h3 className="text-lg font-bold text-gray-900 mb-2">{f.title}</h3>
                <p className="text-gray-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl sm:text-4xl font-bold text-gray-900 mb-4">How It Works</h2>
            <p className="text-lg text-gray-500">Three simple steps to career success</p>
          </div>

          <div className="grid md:grid-cols-3 gap-12">
            {[
              { step: '01', title: 'Upload Resume', desc: 'Upload your PDF resume and paste the target job description. Our AI extracts and analyzes everything instantly.' },
              { step: '02', title: 'Get AI Analysis', desc: 'Receive detailed ATS score, missing keywords, improvement suggestions, and section-by-section feedback.' },
              { step: '03', title: 'Practice & Improve', desc: 'Take AI-powered mock interviews, get scored on every answer, and track your improvement over time.' },
            ].map((item) => (
              <div key={item.step} className="text-center">
                <div className="w-16 h-16 bg-primary-600 text-white rounded-2xl flex items-center justify-center mx-auto mb-6 text-xl font-bold">
                  {item.step}
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-3">{item.title}</h3>
                <p className="text-gray-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-16 bg-primary-600">
        <div className="max-w-4xl mx-auto text-center px-4">
          <h2 className="text-3xl font-bold text-white mb-4">Ready to Accelerate Your Career?</h2>
          <p className="text-blue-100 mb-8 text-lg">Join now and start preparing smarter with AI-powered tools.</p>
          <Link
            to={isAuthenticated ? '/dashboard' : '/register'}
            className="inline-block bg-white text-primary-700 font-bold py-3.5 px-10 rounded-xl hover:bg-blue-50 transition-all shadow-lg text-lg"
          >
            {isAuthenticated ? 'Go to Dashboard' : 'Get Started Free'}
          </Link>
        </div>
      </section>
    </div>
  );
}
