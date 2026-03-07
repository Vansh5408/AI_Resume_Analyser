import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { HiOutlineDocumentText, HiOutlineChatAlt2, HiOutlineChartBar, HiOutlineTrendingUp } from 'react-icons/hi';

export default function Dashboard() {
  const { user } = useAuth();
  const [resumeHistory, setResumeHistory] = useState([]);
  const [interviewHistory, setInterviewHistory] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const loadDashboardData = async () => {
    try {
      const [resumeRes, interviewRes] = await Promise.all([
        api.get('/resume/history'),
        api.get('/interview/history'),
      ]);
      setResumeHistory(resumeRes.data.data || []);
      setInterviewHistory(interviewRes.data.data || []);
    } catch (err) {
      console.error('Dashboard load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const latestAts = resumeHistory.length > 0 ? resumeHistory[0].atsScore : null;
  const latestInterview = interviewHistory.length > 0 ? interviewHistory[0].overallScore : null;
  const completedInterviews = interviewHistory.filter((i) => i.status === 'completed').length;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="spinner w-10 h-10"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      {/* Welcome */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">
          Welcome back, <span className="gradient-text">{user?.name}</span>
        </h1>
        <p className="text-gray-500 mt-1">Here's your career preparation overview</p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        <div className="card flex items-center gap-4">
          <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center">
            <HiOutlineDocumentText className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500">Resumes Analyzed</p>
            <p className="text-2xl font-bold text-gray-900">{resumeHistory.length}</p>
          </div>
        </div>

        <div className="card flex items-center gap-4">
          <div className="w-12 h-12 bg-green-100 text-green-600 rounded-xl flex items-center justify-center">
            <HiOutlineTrendingUp className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500">Latest ATS Score</p>
            <p className="text-2xl font-bold text-gray-900">{latestAts !== null ? `${latestAts}%` : '--'}</p>
          </div>
        </div>

        <div className="card flex items-center gap-4">
          <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-xl flex items-center justify-center">
            <HiOutlineChatAlt2 className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500">Interviews Taken</p>
            <p className="text-2xl font-bold text-gray-900">{completedInterviews}</p>
          </div>
        </div>

        <div className="card flex items-center gap-4">
          <div className="w-12 h-12 bg-orange-100 text-orange-600 rounded-xl flex items-center justify-center">
            <HiOutlineChartBar className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm text-gray-500">Latest Interview</p>
            <p className="text-2xl font-bold text-gray-900">{latestInterview !== null ? `${latestInterview}%` : '--'}</p>
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid md:grid-cols-2 gap-8 mb-10">
        <div className="card bg-gradient-to-br from-primary-50 to-blue-50 border-primary-100">
          <h2 className="text-xl font-bold text-gray-900 mb-3">Resume Analyzer</h2>
          <p className="text-gray-600 mb-5">Upload your resume and paste a job description to get an instant ATS score with AI-powered suggestions.</p>
          <Link to="/resume-analyzer" className="btn-primary inline-block">
            Analyze Resume
          </Link>
        </div>

        <div className="card bg-gradient-to-br from-green-50 to-emerald-50 border-green-100">
          <h2 className="text-xl font-bold text-gray-900 mb-3">Interview Simulator</h2>
          <p className="text-gray-600 mb-5">Practice interviews with AI-generated questions tailored to your role and experience level.</p>
          <Link to="/interview" className="btn-success inline-block">
            Start Interview
          </Link>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="grid md:grid-cols-2 gap-8">
        {/* Resume History */}
        <div className="card">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Recent Resume Analyses</h3>
          {resumeHistory.length === 0 ? (
            <p className="text-gray-400 text-sm">No analyses yet. Upload your first resume!</p>
          ) : (
            <div className="space-y-3">
              {resumeHistory.slice(0, 5).map((r) => (
                <Link to={`/resume-analyzer`} key={r._id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{r.fileName}</p>
                    <p className="text-xs text-gray-400">{new Date(r.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div className={`text-lg font-bold ${r.atsScore >= 70 ? 'text-green-600' : r.atsScore >= 50 ? 'text-yellow-600' : 'text-red-600'}`}>
                    {r.atsScore}%
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Interview History */}
        <div className="card">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Recent Interviews</h3>
          {interviewHistory.length === 0 ? (
            <p className="text-gray-400 text-sm">No interviews yet. Start your first mock interview!</p>
          ) : (
            <div className="space-y-3">
              {interviewHistory.slice(0, 5).map((i) => (
                <Link to={`/interview`} key={i._id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors">
                  <div>
                    <p className="text-sm font-medium text-gray-800">{i.role}</p>
                    <p className="text-xs text-gray-400">{i.experienceLevel} &middot; {new Date(i.createdAt).toLocaleDateString()}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {i.status === 'completed' ? (
                      <span className={`text-lg font-bold ${i.overallScore >= 70 ? 'text-green-600' : i.overallScore >= 50 ? 'text-yellow-600' : 'text-red-600'}`}>
                        {i.overallScore}%
                      </span>
                    ) : (
                      <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded-full font-medium">In Progress</span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
