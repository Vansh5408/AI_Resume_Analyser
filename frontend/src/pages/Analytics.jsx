import { useEffect, useState } from 'react';
import api from '../services/api';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar, Doughnut } from 'react-chartjs-2';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, ArcElement, Title, Tooltip, Legend, Filler);

export default function Analytics() {
  const [interviewData, setInterviewData] = useState(null);
  const [resumeData, setResumeData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    try {
      const [intRes, resRes] = await Promise.all([
        api.get('/interview/analytics/summary'),
        api.get('/resume/history'),
      ]);
      setInterviewData(intRes.data.data);
      setResumeData(resRes.data.data || []);
    } catch (err) {
      console.error('Analytics load error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="spinner w-10 h-10"></div>
      </div>
    );
  }

  const hasData = (interviewData?.totalInterviews > 0) || (resumeData.length > 0);

  // Interview score trend chart
  const scoreTrend = interviewData?.scoreTrend || [];
  const trendLabels = scoreTrend.map((s) => new Date(s.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));

  const lineChartData = {
    labels: trendLabels,
    datasets: [
      {
        label: 'Interview Score',
        data: scoreTrend.map((s) => s.score),
        borderColor: '#3b82f6',
        backgroundColor: 'rgba(59, 130, 246, 0.1)',
        fill: true,
        tension: 0.4,
        pointRadius: 5,
        pointBackgroundColor: '#3b82f6',
      },
    ],
  };

  const lineChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      title: { display: true, text: 'Interview Score Trend', font: { size: 16, weight: 'bold' } },
    },
    scales: {
      y: { min: 0, max: 100, ticks: { stepSize: 20 } },
    },
  };

  // Role performance bar chart
  const byRole = interviewData?.byRole || [];
  const barChartData = {
    labels: byRole.map((r) => r.role.replace(' Developer', '').replace(' Engineer', '')),
    datasets: [
      {
        label: 'Average Score',
        data: byRole.map((r) => r.avgScore),
        backgroundColor: ['#3b82f6', '#22c55e', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#f97316'],
        borderRadius: 8,
      },
    ],
  };

  const barChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      title: { display: true, text: 'Performance by Role', font: { size: 16, weight: 'bold' } },
    },
    scales: {
      y: { min: 0, max: 100 },
    },
  };

  // Resume ATS score trend
  const resumeScores = [...resumeData].reverse();
  const resumeLabels = resumeScores.map((r) => new Date(r.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));

  const atsChartData = {
    labels: resumeLabels,
    datasets: [
      {
        label: 'ATS Score',
        data: resumeScores.map((r) => r.atsScore),
        borderColor: '#22c55e',
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
        fill: true,
        tension: 0.4,
        pointRadius: 5,
        pointBackgroundColor: '#22c55e',
      },
    ],
  };

  // Overview doughnut
  const avgInterview = interviewData?.avgScore || 0;
  const avgAts = resumeData.length > 0 ? Math.round(resumeData.reduce((s, r) => s + r.atsScore, 0) / resumeData.length) : 0;

  const doughnutData = {
    labels: ['Interview Avg', 'Resume Avg', 'Remaining'],
    datasets: [
      {
        data: [avgInterview, avgAts, Math.max(0, 200 - avgInterview - avgAts)],
        backgroundColor: ['#3b82f6', '#22c55e', '#e5e7eb'],
        borderWidth: 0,
      },
    ],
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Performance Analytics</h1>
        <p className="text-gray-500 mt-1">Track your improvement over time</p>
      </div>

      {!hasData ? (
        <div className="card text-center py-16">
          <p className="text-gray-400 text-lg mb-2">No data yet</p>
          <p className="text-gray-400 text-sm">Complete resume analyses and interviews to see your analytics here.</p>
        </div>
      ) : (
        <>
          {/* Stats Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-8">
            <div className="card text-center">
              <p className="text-sm text-gray-500">Resumes Analyzed</p>
              <p className="text-3xl font-bold text-primary-600">{resumeData.length}</p>
            </div>
            <div className="card text-center">
              <p className="text-sm text-gray-500">Avg ATS Score</p>
              <p className="text-3xl font-bold text-green-600">{avgAts}%</p>
            </div>
            <div className="card text-center">
              <p className="text-sm text-gray-500">Interviews Taken</p>
              <p className="text-3xl font-bold text-purple-600">{interviewData?.totalInterviews || 0}</p>
            </div>
            <div className="card text-center">
              <p className="text-sm text-gray-500">Avg Interview Score</p>
              <p className="text-3xl font-bold text-blue-600">{avgInterview}%</p>
            </div>
          </div>

          {/* Charts */}
          <div className="grid lg:grid-cols-2 gap-8 mb-8">
            {scoreTrend.length > 0 && (
              <div className="card" style={{ height: 350 }}>
                <Line data={lineChartData} options={lineChartOptions} />
              </div>
            )}

            {byRole.length > 0 && (
              <div className="card" style={{ height: 350 }}>
                <Bar data={barChartData} options={barChartOptions} />
              </div>
            )}

            {resumeScores.length > 0 && (
              <div className="card" style={{ height: 350 }}>
                <Line data={atsChartData} options={{ ...lineChartOptions, plugins: { ...lineChartOptions.plugins, title: { ...lineChartOptions.plugins.title, text: 'ATS Score Trend' } } }} />
              </div>
            )}

            <div className="card flex flex-col items-center justify-center" style={{ height: 350 }}>
              <h3 className="text-lg font-bold text-gray-900 mb-4">Overall Readiness</h3>
              <div style={{ width: 200, height: 200 }}>
                <Doughnut data={doughnutData} options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } }} />
              </div>
            </div>
          </div>

          {/* Role Breakdown Table */}
          {byRole.length > 0 && (
            <div className="card">
              <h3 className="text-lg font-bold text-gray-900 mb-4">Detailed Role Performance</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-gray-500 border-b">
                      <th className="pb-3 font-medium">Role</th>
                      <th className="pb-3 font-medium">Interviews</th>
                      <th className="pb-3 font-medium">Avg Score</th>
                      <th className="pb-3 font-medium">Performance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byRole.map((r) => (
                      <tr key={r.role} className="border-b border-gray-100">
                        <td className="py-3 font-medium text-gray-900">{r.role}</td>
                        <td className="py-3 text-gray-600">{r.count}</td>
                        <td className="py-3">
                          <span className={`font-bold ${r.avgScore >= 70 ? 'text-green-600' : r.avgScore >= 50 ? 'text-yellow-600' : 'text-red-600'}`}>
                            {r.avgScore}%
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="w-full bg-gray-200 rounded-full h-2 max-w-32">
                            <div
                              className={`h-2 rounded-full ${r.avgScore >= 70 ? 'bg-green-500' : r.avgScore >= 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
                              style={{ width: `${r.avgScore}%` }}
                            />
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
