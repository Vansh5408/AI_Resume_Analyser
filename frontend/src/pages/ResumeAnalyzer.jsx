import { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import ScoreRing from '../components/ScoreRing';
import { HiOutlineUpload, HiOutlineDocumentText, HiOutlineCheckCircle, HiOutlineXCircle, HiOutlineExclamation, HiOutlineLightBulb, HiOutlineSparkles, HiOutlineDownload, HiOutlineClipboardCopy } from 'react-icons/hi';

export default function ResumeAnalyzer() {
  const [file, setFile] = useState(null);
  const [jobDescription, setJobDescription] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [improvedResume, setImprovedResume] = useState(null);
  const [improvingResume, setImprovingResume] = useState(false);

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (selected && selected.type === 'application/pdf') {
      setFile(selected);
    } else {
      toast.error('Please select a PDF file');
    }
  };

  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!file) return toast.error('Please upload your resume (PDF)');
    if (!jobDescription || jobDescription.trim().length < 20) {
      return toast.error('Please enter a job description (at least 20 characters)');
    }

    setLoading(true);
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('resume', file);
      formData.append('jobDescription', jobDescription);

      const res = await api.post('/resume/analyze', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setResult(res.data.data);
      toast.success('Analysis complete!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const getScoreColor = (score) => {
    if (score >= 80) return 'text-green-600 bg-green-50';
    if (score >= 60) return 'text-yellow-600 bg-yellow-50';
    if (score >= 40) return 'text-orange-600 bg-orange-50';
    return 'text-red-600 bg-red-50';
  };

  // Get AI-improved resume
  const handleImproveResume = async () => {
    if (!result?.id) return;
    setImprovingResume(true);
    setImprovedResume(null);
    try {
      const res = await api.post('/resume/improve', { analysisId: result.id });
      setImprovedResume(res.data.data);
      toast.success('AI-improved resume content generated!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate improved resume');
    } finally {
      setImprovingResume(false);
    }
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard!');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">AI Resume Analyzer</h1>
        <p className="text-gray-500 mt-1">Upload your resume and get instant ATS score with AI-powered suggestions</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-8">
        {/* Upload Form */}
        <div className="card">
          <form onSubmit={handleAnalyze} className="space-y-6">
            {/* File Upload */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Upload Resume (PDF)</label>
              <label className="flex flex-col items-center justify-center w-full h-40 border-2 border-dashed border-gray-300 rounded-xl cursor-pointer hover:border-primary-400 hover:bg-primary-50/30 transition-all">
                <div className="flex flex-col items-center justify-center py-4">
                  {file ? (
                    <>
                      <HiOutlineDocumentText className="w-10 h-10 text-primary-500 mb-2" />
                      <p className="text-sm font-medium text-gray-700">{file.name}</p>
                      <p className="text-xs text-gray-400">{(file.size / 1024).toFixed(1)} KB</p>
                    </>
                  ) : (
                    <>
                      <HiOutlineUpload className="w-10 h-10 text-gray-400 mb-2" />
                      <p className="text-sm text-gray-500">Click to upload PDF</p>
                      <p className="text-xs text-gray-400">Max 5MB</p>
                    </>
                  )}
                </div>
                <input type="file" accept=".pdf" onChange={handleFileChange} className="hidden" />
              </label>
            </div>

            {/* Job Description */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">Job Description</label>
              <textarea
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste the target job description here... Include required skills, responsibilities, and qualifications."
                rows={8}
                className="input-field resize-none"
              />
              <p className="text-xs text-gray-400 mt-1">{jobDescription.length} characters</p>
            </div>

            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 text-lg py-3">
              {loading ? (
                <>
                  <div className="spinner"></div>
                  Analyzing with AI...
                </>
              ) : (
                <>
                  <HiOutlineLightBulb className="w-5 h-5" />
                  Analyze Resume
                </>
              )}
            </button>
          </form>
        </div>

        {/* Results Panel */}
        <div>
          {!result && !loading && (
            <div className="card flex flex-col items-center justify-center h-full min-h-[400px] text-center">
              <HiOutlineDocumentText className="w-16 h-16 text-gray-300 mb-4" />
              <h3 className="text-lg font-medium text-gray-400">No Analysis Yet</h3>
              <p className="text-sm text-gray-400 mt-1">Upload a resume and job description to get started</p>
            </div>
          )}

          {loading && (
            <div className="card flex flex-col items-center justify-center h-full min-h-[400px]">
              <div className="spinner w-12 h-12 mb-4"></div>
              <h3 className="text-lg font-medium text-gray-600">Analyzing your resume...</h3>
              <p className="text-sm text-gray-400 mt-1">AI is reviewing keywords, structure, and formatting</p>
            </div>
          )}

          {result && (
            <div className="space-y-6 animate-slide-up">
              {/* Score Overview */}
              <div className="card">
                <h3 className="text-lg font-bold text-gray-900 mb-6">Score Overview</h3>
                <div className="flex flex-wrap justify-center gap-8">
                  <ScoreRing score={result.atsScore} label="ATS Score" size={130} />
                  <ScoreRing score={result.keywordScore} label="Keywords" size={100} />
                  <ScoreRing score={result.formattingScore} label="Formatting" size={100} />
                </div>
              </div>

              {/* Section Analysis */}
              <div className="card">
                <h3 className="text-lg font-bold text-gray-900 mb-4">Resume Sections</h3>
                <div className="grid grid-cols-2 gap-3">
                  {Object.entries(result.sectionAnalysis || {}).map(([key, value]) => (
                    <div key={key} className={`flex items-center gap-2 p-2.5 rounded-lg ${value ? 'bg-green-50' : 'bg-red-50'}`}>
                      {value ? (
                        <HiOutlineCheckCircle className="w-5 h-5 text-green-500 flex-shrink-0" />
                      ) : (
                        <HiOutlineXCircle className="w-5 h-5 text-red-500 flex-shrink-0" />
                      )}
                      <span className={`text-sm font-medium ${value ? 'text-green-700' : 'text-red-700'}`}>
                        {key.replace('has', '')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Matched Keywords */}
              {result.matchedKeywords?.length > 0 && (
                <div className="card">
                  <h3 className="text-lg font-bold text-gray-900 mb-3">
                    <HiOutlineCheckCircle className="w-5 h-5 text-green-500 inline mr-1" />
                    Matched Keywords ({result.matchedKeywords.length})
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {result.matchedKeywords.slice(0, 30).map((kw) => (
                      <span key={kw} className="px-2.5 py-1 bg-green-100 text-green-700 text-xs font-medium rounded-full">
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Missing Keywords */}
              {result.missingKeywords?.length > 0 && (
                <div className="card">
                  <h3 className="text-lg font-bold text-gray-900 mb-3">
                    <HiOutlineExclamation className="w-5 h-5 text-red-500 inline mr-1" />
                    Missing Keywords ({result.missingKeywords.length})
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {result.missingKeywords.slice(0, 20).map((kw) => (
                      <span key={kw} className="px-2.5 py-1 bg-red-100 text-red-700 text-xs font-medium rounded-full">
                        {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Action Verbs */}
              <div className="card">
                <h3 className="text-lg font-bold text-gray-900 mb-3">Action Verbs</h3>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm font-medium text-green-600 mb-2">Used ({result.actionVerbsUsed?.length || 0})</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(result.actionVerbsUsed || []).slice(0, 10).map((v) => (
                        <span key={v} className="px-2 py-0.5 bg-green-50 text-green-700 text-xs rounded">{v}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-orange-600 mb-2">Suggested</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(result.actionVerbsMissing || []).slice(0, 8).map((v) => (
                        <span key={v} className="px-2 py-0.5 bg-orange-50 text-orange-700 text-xs rounded">{v}</span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* AI Suggestions */}
              {result.suggestions?.length > 0 && (
                <div className="card border-primary-200 bg-primary-50/30">
                  <h3 className="text-lg font-bold text-gray-900 mb-3">
                    <HiOutlineLightBulb className="w-5 h-5 text-primary-500 inline mr-1" />
                    AI Improvement Suggestions
                  </h3>
                  <ul className="space-y-2.5">
                    {result.suggestions.map((s, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="w-5 h-5 bg-primary-100 text-primary-700 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold mt-0.5">
                          {i + 1}
                        </span>
                        <span className="text-sm text-gray-700">{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* AI Deep Analysis */}
              {result.aiAnalysis && (
                <div className="card">
                  <h3 className="text-lg font-bold text-gray-900 mb-3">AI Deep Analysis</h3>
                  {result.aiAnalysis.overallAssessment && (
                    <p className="text-sm text-gray-700 mb-4 p-3 bg-gray-50 rounded-lg">{result.aiAnalysis.overallAssessment}</p>
                  )}
                  {result.aiAnalysis.strongPoints?.length > 0 && (
                    <div className="mb-3">
                      <p className="text-sm font-semibold text-green-700 mb-1">Strong Points:</p>
                      <ul className="list-disc list-inside text-sm text-gray-600 space-y-1">
                        {result.aiAnalysis.strongPoints.map((p, i) => <li key={i}>{p}</li>)}
                      </ul>
                    </div>
                  )}
                  {result.aiAnalysis.weakPoints?.length > 0 && (
                    <div className="mb-3">
                      <p className="text-sm font-semibold text-red-700 mb-1">Areas to Improve:</p>
                      <ul className="list-disc list-inside text-sm text-gray-600 space-y-1">
                        {result.aiAnalysis.weakPoints.map((p, i) => <li key={i}>{p}</li>)}
                      </ul>
                    </div>
                  )}
                  {result.aiAnalysis.phrasingImprovements?.length > 0 && (
                    <div className="mb-3">
                      <p className="text-sm font-semibold text-primary-700 mb-2">Phrasing Improvements:</p>
                      <div className="space-y-2">
                        {result.aiAnalysis.phrasingImprovements.map((item, i) => (
                          <div key={i} className="p-2.5 bg-gray-50 rounded-lg">
                            <p className="text-xs text-red-600 line-through mb-1">{item.original}</p>
                            <p className="text-xs text-green-700 font-medium">{item.improved}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {result.aiAnalysis.industryInsights && (
                    <div className="p-3 bg-blue-50 border border-blue-100 rounded-lg">
                      <p className="text-sm text-blue-800 font-medium">Industry Insight</p>
                      <p className="text-sm text-blue-700">{result.aiAnalysis.industryInsights}</p>
                    </div>
                  )}
                </div>
              )}

              {/* AI Resume Improvement Button */}
              <div className="card border-accent-200 bg-gradient-to-r from-accent-50 to-primary-50">
                <div className="text-center">
                  <h3 className="text-lg font-bold text-gray-900 mb-2">
                    <HiOutlineSparkles className="w-5 h-5 text-accent-500 inline mr-1" />
                    AI Resume Enhancer
                  </h3>
                  <p className="text-sm text-gray-600 mb-4">
                    Get AI-generated improved resume content tailored to the job description
                  </p>
                  <button
                    onClick={handleImproveResume}
                    disabled={improvingResume}
                    className="btn-success inline-flex items-center gap-2"
                  >
                    {improvingResume ? (
                      <>
                        <div className="spinner"></div>
                        Generating Improved Resume...
                      </>
                    ) : (
                      <>
                        <HiOutlineSparkles className="w-5 h-5" />
                        Generate Improved Resume
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Improved Resume Content */}
              {improvedResume && (
                <div className="space-y-4 animate-slide-up">
                  {/* Improved Summary */}
                  {improvedResume.improvedSummary && (
                    <div className="card border-green-200">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-lg font-bold text-gray-900">Improved Professional Summary</h3>
                        <button
                          onClick={() => copyToClipboard(improvedResume.improvedSummary)}
                          className="text-gray-400 hover:text-primary-500 transition-colors"
                          title="Copy to clipboard"
                        >
                          <HiOutlineClipboardCopy className="w-5 h-5" />
                        </button>
                      </div>
                      <p className="text-sm text-gray-700 p-3 bg-green-50 rounded-lg leading-relaxed">
                        {improvedResume.improvedSummary}
                      </p>
                    </div>
                  )}

                  {/* Improved Bullet Points */}
                  {improvedResume.improvedBulletPoints?.length > 0 && (
                    <div className="card border-blue-200">
                      <h3 className="text-lg font-bold text-gray-900 mb-3">Enhanced Bullet Points</h3>
                      <div className="space-y-3">
                        {improvedResume.improvedBulletPoints.map((item, i) => (
                          <div key={i} className="p-3 bg-gray-50 rounded-lg">
                            <div className="flex items-start justify-between">
                              <div className="flex-1">
                                <p className="text-xs text-red-500 line-through mb-1.5">{item.original}</p>
                                <p className="text-sm text-green-700 font-medium">{item.improved}</p>
                              </div>
                              <button
                                onClick={() => copyToClipboard(item.improved)}
                                className="text-gray-400 hover:text-primary-500 transition-colors ml-2 flex-shrink-0"
                                title="Copy improved version"
                              >
                                <HiOutlineClipboardCopy className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Suggested Skills */}
                  {improvedResume.suggestedSkillsSection?.length > 0 && (
                    <div className="card border-purple-200">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-lg font-bold text-gray-900">Suggested Skills Section</h3>
                        <button
                          onClick={() => copyToClipboard(improvedResume.suggestedSkillsSection.join(', '))}
                          className="text-gray-400 hover:text-primary-500 transition-colors"
                          title="Copy all skills"
                        >
                          <HiOutlineClipboardCopy className="w-5 h-5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {improvedResume.suggestedSkillsSection.map((skill, i) => (
                          <span key={i} className="px-3 py-1.5 bg-purple-100 text-purple-700 text-sm font-medium rounded-full">
                            {skill}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Overall Tips */}
                  {improvedResume.overallTips && (
                    <div className="card border-amber-200 bg-amber-50/30">
                      <h3 className="text-lg font-bold text-gray-900 mb-2">
                        <HiOutlineLightBulb className="w-5 h-5 text-amber-500 inline mr-1" />
                        Expert Tips
                      </h3>
                      <p className="text-sm text-gray-700">{improvedResume.overallTips}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
