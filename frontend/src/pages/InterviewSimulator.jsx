import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api, { AI_REQUEST_TIMEOUT, getApiErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  ROLES,
  LEVELS,
  FOCUS_OPTIONS,
  QUESTION_COUNTS,
  formatTimer,
  getScoreTextClass,
  getResourceId,
} from '../constants/options';
import ScoreRing from '../components/ScoreRing';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import AiModeBadge from '../components/AiModeBadge';
import {
  HiOutlinePlay,
  HiOutlineClock,
  HiOutlineCheck,
  HiOutlineChevronRight,
  HiOutlineLightBulb,
  HiOutlineMicrophone,
  HiOutlineStop,
  HiOutlineDocumentText,
  HiOutlineFlag,
  HiOutlineTrash,
  HiOutlineChevronDown,
  HiOutlineChevronUp,
} from 'react-icons/hi';

const MIN_ANSWER_LEN = 5;

function countWords(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export default function InterviewSimulator() {
  const { id: routeId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [phase, setPhase] = useState('setup'); // setup | interview | results
  const [role, setRole] = useState(user?.targetRole || '');
  const [level, setLevel] = useState(user?.experienceLevel || '');
  const [focus, setFocus] = useState('mixed');
  const [questionCount, setQuestionCount] = useState(5);
  const [selectedResumeId, setSelectedResumeId] = useState(searchParams.get('analysisId') || '');
  const [resumes, setResumes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [error, setError] = useState('');

  // Interview state
  const [interview, setInterview] = useState(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answer, setAnswer] = useState('');
  const [timer, setTimer] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [showSampleAnswer, setShowSampleAnswer] = useState(false);
  const [allFeedback, setAllFeedback] = useState([]);
  const [expandedTranscriptIdx, setExpandedTranscriptIdx] = useState(null);
  const [interviewResult, setInterviewResult] = useState(null);

  const timerRef = useRef(null);
  const recognitionRef = useRef(null);
  const voicePrefixRef = useRef('');
  const [isListening, setIsListening] = useState(false);

  const stopSpeech = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already stopped
    }
    setIsListening(false);
  }, []);

  // Pre-fill defaults from user profile when available
  useEffect(() => {
    if (!role && user?.targetRole) setRole(user.targetRole);
    if (!level && user?.experienceLevel) setLevel(user.experienceLevel);
  }, [user?.targetRole, user?.experienceLevel, role, level]);

  // Load user's analyzed resumes for resume-tailored mode
  useEffect(() => {
    if (phase !== 'setup') return undefined;
    const controller = new AbortController();
    api
      .get('/resume/history?limit=15', { signal: controller.signal })
      .then((res) => setResumes(res.data?.data || []))
      .catch(() => {
        // Non-critical; keep standard mode available
      });
    return () => controller.abort();
  }, [phase]);

  // Load saved / in-progress interview when visiting /interview/:id
  useEffect(() => {
    if (!routeId) return undefined;
    const activeId = getResourceId(interview);
    if (activeId && activeId === routeId) return undefined;

    const controller = new AbortController();
    let active = true;
    setLoadingSession(true);
    setError('');

    api
      .get(`/interview/${routeId}`, { signal: controller.signal })
      .then((res) => {
        if (!active) return;
        const data = res.data?.data;
        if (!data || !Array.isArray(data.questions) || data.questions.length === 0) {
          setError('Interview session has no questions.');
          return;
        }
        setInterview(data);

        const answered = data.questions
          .filter((q) => typeof q.answer === 'string' && q.answer.trim().length > 0)
          .map((q) => ({
            questionId: q.id || q._id,
            question: q.question,
            type: q.type,
            difficulty: q.difficulty,
            answer: q.answer,
            score: q.score ?? q.evaluation?.overall ?? 0,
            evaluation: q.evaluation || {},
            feedback: q.feedback || '',
            improvementTips: q.improvementTips || [],
            idealAnswerPoints: q.idealAnswerPoints || [],
            sampleAnswer: q.sampleAnswer || '',
          }));
        setAllFeedback(answered);

        if (data.status === 'completed') {
          setInterviewResult({
            overallScore: data.overallScore ?? 0,
            overallFeedback: data.overallFeedback || '',
          });
          setPhase('results');
        } else {
          const firstUnanswered = data.questions.findIndex(
            (q) => !(typeof q.answer === 'string' && q.answer.trim().length > 0)
          );
          if (firstUnanswered === -1) {
            setInterviewResult({
              overallScore: data.overallScore ?? 0,
              overallFeedback: data.overallFeedback || '',
            });
            setPhase('results');
          } else {
            setCurrentQ(firstUnanswered);
            setAnswer('');
            setFeedback(null);
            setTimer(0);
            setPhase('interview');
          }
        }
      })
      .catch((err) => {
        if (!active || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
        setError(getApiErrorMessage(err, 'Could not load interview session.'));
      })
      .finally(() => {
        if (active) setLoadingSession(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [routeId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Timer pauses when feedback is shown OR evaluating is in progress; automatically resumes if evaluation errors
  useEffect(() => {
    if (phase === 'interview' && !feedback && !evaluating) {
      timerRef.current = window.setInterval(() => setTimer((t) => t + 1), 1000);
    }
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [phase, feedback, evaluating, currentQ]);

  // Warn before accidental reload/close during an active interview
  useEffect(() => {
    if (phase !== 'interview') return undefined;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [phase]);

  // Stop speech on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  const toggleSpeechToText = () => {
    if (isListening) {
      stopSpeech();
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('Speech recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    // Create a fresh recognizer per session so event.results never overlaps prior recordings
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    // Preserve whatever text the user already typed or recorded
    voicePrefixRef.current = answer.trim() ? `${answer.trim()} ` : '';

    recognition.onresult = (event) => {
      let sessionTranscript = '';
      for (let i = 0; i < event.results.length; i += 1) {
        sessionTranscript += event.results[i][0].transcript;
      }
      setAnswer(`${voicePrefixRef.current}${sessionTranscript}`);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      recognitionRef.current = null;
      if (event.error === 'not-allowed') {
        toast.error('Microphone access denied. Please allow microphone permission.');
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        toast.error('Voice input stopped unexpectedly.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
      setIsListening(true);
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      toast.error('Could not start microphone recording.');
    }
  };

  const handleStart = async () => {
    setError('');
    if (!role || !level) {
      setError('Please select a job role and experience level.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        role,
        experienceLevel: level,
        questionCount,
        focus,
      };
      if (selectedResumeId) payload.resumeAnalysisId = selectedResumeId;

      const res = await api.post('/interview/start', payload, {
        timeout: AI_REQUEST_TIMEOUT,
      });
      const data = res.data?.data;
      if (!data || !Array.isArray(data.questions) || data.questions.length === 0) {
        throw new Error('Server returned no interview questions.');
      }

      setInterview(data);
      setCurrentQ(0);
      setAnswer('');
      setFeedback(null);
      setShowSampleAnswer(false);
      setAllFeedback([]);
      setInterviewResult(null);
      setTimer(0);
      setConfirmFinish(false);
      setPhase('interview');

      const newId = getResourceId(data);
      if (newId) navigate(`/interview/${newId}`, { replace: true });
      toast.success('Interview started! Good luck.');
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to start interview.');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitAnswer = async () => {
    setError('');
    const trimmed = answer.trim();
    if (trimmed.length < MIN_ANSWER_LEN) {
      toast.error(`Please provide at least ${MIN_ANSWER_LEN} characters for a meaningful evaluation.`);
      return;
    }

    stopSpeech();
    const question = interview?.questions?.[currentQ];
    if (!question) return;

    setEvaluating(true);
    setFeedback(null);
    setShowSampleAnswer(false);

    try {
      const res = await api.post(
        '/interview/evaluate',
        {
          interviewId: getResourceId(interview),
          questionId: question.id || question._id,
          answer: trimmed,
          timeSpent: timer,
        },
        { timeout: AI_REQUEST_TIMEOUT }
      );

      const fb = res.data?.data;
      if (!fb) throw new Error('Empty evaluation response.');

      setFeedback(fb);
      setAllFeedback((prev) => [
        ...prev,
        {
          questionId: question.id || question._id,
          question: question.question,
          type: question.type,
          difficulty: question.difficulty,
          answer: trimmed,
          ...fb,
        },
      ]);

      if (fb.interviewCompleted) {
        setInterviewResult({
          overallScore: fb.overallScore ?? 0,
          overallFeedback: fb.overallFeedback || '',
        });
      }
    } catch (err) {
      if (err?.response?.status === 409) {
        toast.error('This question was already submitted or the interview ended.');
      } else {
        toast.error(getApiErrorMessage(err, 'Evaluation failed. You can retry submitting.'));
      }
      // Note: timer automatically resumes via useEffect once evaluating flips back to false
    } finally {
      setEvaluating(false);
    }
  };

  const handleNext = () => {
    stopSpeech();
    setCurrentQ((prev) => prev + 1);
    setAnswer('');
    setFeedback(null);
    setShowSampleAnswer(false);
    setConfirmFinish(false);
    setTimer(0);
  };

  const handleFinishEarly = async () => {
    const id = getResourceId(interview);
    if (!id) return;
    stopSpeech();
    setFinishing(true);
    try {
      const res = await api.post(`/interview/${id}/finish`);
      const data = res.data?.data;
      setInterviewResult({
        overallScore: data?.overallScore ?? 0,
        overallFeedback: data?.overallFeedback || '',
      });
      setConfirmFinish(false);
      setPhase('results');
      toast.success('Interview finalized.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not finish interview.'));
    } finally {
      setFinishing(false);
    }
  };

  const handleDeleteSession = async () => {
    const id = getResourceId(interview);
    if (!id) return;
    try {
      await api.delete(`/interview/${id}`);
      toast.success('Interview deleted.');
      handleRestart();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete interview.'));
    }
  };

  const handleRestart = () => {
    stopSpeech();
    setPhase('setup');
    setInterview(null);
    setCurrentQ(0);
    setAnswer('');
    setFeedback(null);
    setShowSampleAnswer(false);
    setAllFeedback([]);
    setInterviewResult(null);
    setExpandedTranscriptIdx(null);
    setConfirmFinish(false);
    setConfirmDelete(false);
    setError('');
    setTimer(0);
    navigate('/interview', { replace: true });
  };

  if (loadingSession) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center gap-3">
        <Spinner size="lg" label="Loading interview session" />
        <p className="text-sm text-slate-500">Loading interview session...</p>
      </div>
    );
  }

  // ── SETUP PHASE ──
  if (phase === 'setup') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900">AI Interview Simulator</h1>
          <p className="text-slate-500 mt-1">
            Configure your mock interview — standard or tailored directly to an analyzed resume
          </p>
        </div>

        <ErrorBanner message={error} className="mb-6" />

        <div className="card space-y-6">
          {/* Role Selection */}
          <div>
            <span className="block text-sm font-semibold text-slate-700 mb-3">Job Role</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="radiogroup" aria-label="Select job role">
              {ROLES.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={role === r}
                  onClick={() => setRole(r)}
                  className={`p-3 rounded-lg border-2 text-sm font-medium transition-all text-left ${
                    role === r
                      ? 'border-primary-500 bg-primary-50 text-primary-800'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Level Selection */}
          <div>
            <span className="block text-sm font-semibold text-slate-700 mb-3">Experience Level</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" role="radiogroup" aria-label="Select experience level">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={level === l}
                  onClick={() => setLevel(l)}
                  className={`p-2.5 rounded-lg border-2 text-sm font-medium transition-all ${
                    level === l
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 hover:border-slate-300 text-slate-700'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {/* Focus + Question Count */}
          <div className="grid sm:grid-cols-2 gap-6">
            <div>
              <span className="block text-sm font-semibold text-slate-700 mb-2">Interview Focus</span>
              <div className="space-y-2" role="radiogroup" aria-label="Select interview focus">
                {FOCUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={focus === opt.value}
                    onClick={() => setFocus(opt.value)}
                    className={`w-full p-2.5 rounded-lg border text-left transition-all ${
                      focus === opt.value
                        ? 'border-primary-500 bg-primary-50 text-primary-800'
                        : 'border-slate-200 hover:border-slate-300 text-slate-700'
                    }`}
                  >
                    <p className="text-sm font-semibold">{opt.label}</p>
                    <p className="text-xs text-slate-500">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-5">
              <div>
                <span className="block text-sm font-semibold text-slate-700 mb-2">
                  Number of Questions: <span className="text-primary-700">{questionCount}</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {QUESTION_COUNTS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={questionCount === count}
                      onClick={() => setQuestionCount(count)}
                      className={`w-10 h-10 rounded-lg border text-sm font-bold transition-all ${
                        questionCount === count
                          ? 'bg-primary-600 text-white border-primary-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="tailored-resume-select" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Resume-Tailored Mode <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <select
                  id="tailored-resume-select"
                  value={selectedResumeId}
                  onChange={(e) => setSelectedResumeId(e.target.value)}
                  className="input-field text-sm"
                >
                  <option value="">Standard Role Interview</option>
                  {resumes.map((r) => {
                    const rid = getResourceId(r);
                    return (
                      <option key={rid} value={rid}>
                        Tailor to: {r.fileName} ({r.atsScore}%)
                      </option>
                    );
                  })}
                </select>
                {selectedResumeId && (
                  <p className="text-xs text-indigo-700 mt-1 flex items-center gap-1">
                    <HiOutlineDocumentText className="w-3.5 h-3.5" />
                    Questions will target gaps from your selected resume &amp; job description.
                  </p>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleStart}
            disabled={loading || !role || !level}
            className="btn-primary w-full text-base py-3 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Spinner size="sm" light label="Generating interview questions" />
                Generating Questions...
              </>
            ) : (
              <>
                <HiOutlinePlay className="w-5 h-5" />
                Start {selectedResumeId ? 'Tailored ' : ''}Interview
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // ── INTERVIEW PHASE ──
  if (phase === 'interview') {
    const questions = interview?.questions || [];
    const question = questions[currentQ];
    if (!question) {
      return (
        <div className="max-w-3xl mx-auto px-4 py-12 text-center">
          <ErrorBanner message="No active question found for this session." />
          <button type="button" onClick={handleRestart} className="btn-primary mt-4">
            Back to Setup
          </button>
        </div>
      );
    }

    const hasSpeechSupport =
      typeof window !== 'undefined' &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    const words = countWords(answer);
    const evalData = feedback?.evaluation || {};

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900 truncate">{interview.role}</h1>
              {interview.mode === 'resume-tailored' && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-xs font-semibold">
                  Resume-Tailored
                </span>
              )}
              <AiModeBadge aiPowered={interview.aiPowered} usedFallback={interview.usedFallback} />
            </div>
            <p className="text-xs text-slate-500 mt-0.5 capitalize">
              {interview.experienceLevel} · {interview.focus || 'mixed'} focus
            </p>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="flex items-center gap-1.5 text-slate-600 bg-white border border-slate-200 px-3 py-1 rounded-lg">
              <HiOutlineClock className="w-4 h-4" />
              <span className="font-mono text-sm font-semibold tabular-nums">{formatTimer(timer)}</span>
            </div>
            <span className="bg-primary-100 text-primary-800 font-bold px-3 py-1 rounded-full text-xs">
              {currentQ + 1} / {questions.length}
            </span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 bg-slate-200 rounded-full mb-6 overflow-hidden">
          <div
            className="h-full bg-primary-600 rounded-full transition-all duration-500"
            style={{ width: `${((currentQ + (feedback ? 1 : 0)) / questions.length) * 100}%` }}
          />
        </div>

        {/* Question Card */}
        <div className="card mb-5 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                question.type === 'technical'
                  ? 'bg-blue-100 text-blue-800'
                  : question.type === 'behavioral'
                  ? 'bg-purple-100 text-purple-800'
                  : 'bg-orange-100 text-orange-800'
              }`}
            >
              {question.type}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                question.difficulty === 'hard'
                  ? 'bg-red-100 text-red-800'
                  : question.difficulty === 'medium'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {question.difficulty}
            </span>
            {question.timeLimit && (
              <span className="text-xs text-slate-500">Suggested: ~{question.timeLimit}s</span>
            )}
          </div>
          <h2 className="text-lg font-semibold text-slate-900 leading-snug">{question.question}</h2>
          {question.expectedTopics?.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-medium text-slate-500">Topics:</span>
              {question.expectedTopics.map((topic) => (
                <span key={topic} className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
                  {topic}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Answer or Feedback */}
        {!feedback ? (
          <div className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="interview-answer" className="text-sm font-semibold text-slate-700">
                Your Answer
              </label>
              {hasSpeechSupport && (
                <button
                  type="button"
                  onClick={toggleSpeechToText}
                  disabled={evaluating}
                  aria-pressed={isListening}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                    isListening
                      ? 'bg-red-100 text-red-800 border-red-300 animate-pulse'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border-slate-200'
                  }`}
                >
                  {isListening ? (
                    <>
                      <HiOutlineStop className="w-4 h-4" />
                      Stop Recording
                    </>
                  ) : (
                    <>
                      <HiOutlineMicrophone className="w-4 h-4" />
                      Voice Input (Appends)
                    </>
                  )}
                </button>
              )}
            </div>

            {isListening && (
              <div className="px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 flex items-center gap-2">
                <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                Listening... Your speech appends cleanly to any text below.
              </div>
            )}

            <textarea
              id="interview-answer"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Write or dictate a structured, specific answer. For behavioral questions, try the STAR method (Situation, Task, Action, Result)."
              rows={7}
              className="input-field resize-y text-sm"
              disabled={evaluating}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                {words} {words === 1 ? 'word' : 'words'} · {answer.trim().length} characters
              </span>
              {answer.trim().length > 0 && answer.trim().length < MIN_ANSWER_LEN && (
                <span className="text-amber-700">Minimum {MIN_ANSWER_LEN} characters required</span>
              )}
            </div>

            <button
              type="button"
              onClick={handleSubmitAnswer}
              disabled={evaluating || answer.trim().length < MIN_ANSWER_LEN}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {evaluating ? (
                <>
                  <Spinner size="sm" light label="Evaluating answer" />
                  Evaluating Answer...
                </>
              ) : (
                <>
                  <HiOutlineCheck className="w-5 h-5" />
                  Submit Answer
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="card border-primary-200 space-y-5 animate-slide-up">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-slate-900">Evaluation</h3>
              <AiModeBadge aiPowered={feedback.aiPowered} usedFallback={feedback.usedFallback} />
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 justify-items-center py-2">
              <ScoreRing score={(feedback.score ?? 0) * 10} label="Overall" size={82} />
              <ScoreRing score={(evalData.accuracy ?? 0) * 10} label="Accuracy" size={76} />
              <ScoreRing score={(evalData.clarity ?? 0) * 10} label="Clarity" size={76} />
              <ScoreRing score={(evalData.confidence ?? 0) * 10} label="Confidence" size={76} />
              <ScoreRing score={(evalData.completeness ?? 0) * 10} label="Complete" size={76} />
              <ScoreRing score={(evalData.depth ?? evalData.completeness ?? 0) * 10} label="Depth" size={76} />
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-100 text-sm text-slate-700 leading-relaxed">
              {feedback.feedback}
            </div>

            {feedback.improvementTips?.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-2 flex items-center gap-1">
                  <HiOutlineLightBulb className="w-4 h-4 text-amber-500" />
                  Improvement Tips
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700">
                  {feedback.improvementTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-primary-600 font-bold">•</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {feedback.idealAnswerPoints?.length > 0 && (
              <div className="p-3.5 bg-blue-50/70 rounded-lg border border-blue-100">
                <h4 className="text-xs font-bold uppercase tracking-wide text-blue-800 mb-1.5">
                  Key Points Covered in Strong Answers
                </h4>
                <ul className="list-disc list-inside text-xs text-blue-950 space-y-1">
                  {feedback.idealAnswerPoints.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}

            {feedback.sampleAnswer && (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowSampleAnswer((prev) => !prev)}
                  className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-700"
                >
                  <span>Sample High-Scoring Answer</span>
                  {showSampleAnswer ? <HiOutlineChevronUp className="w-4 h-4" /> : <HiOutlineChevronDown className="w-4 h-4" />}
                </button>
                {showSampleAnswer && (
                  <p className="p-4 text-xs text-slate-700 leading-relaxed whitespace-pre-line bg-white">
                    {feedback.sampleAnswer}
                  </p>
                )}
              </div>
            )}

            {!feedback.interviewCompleted ? (
              <button
                type="button"
                onClick={handleNext}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                Next Question
                <HiOutlineChevronRight className="w-5 h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPhase('results')}
                className="btn-success w-full flex items-center justify-center gap-2"
              >
                View Final Results
                <HiOutlineChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
        )}

        {/* End Interview Early */}
        {allFeedback.length > 0 && !feedback?.interviewCompleted && (
          <div className="mt-5 flex justify-end">
            {confirmFinish ? (
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg text-xs">
                <span className="text-amber-900 font-medium">
                  Finish early using {allFeedback.length} answered {allFeedback.length === 1 ? 'question' : 'questions'}?
                </span>
                <button
                  type="button"
                  onClick={handleFinishEarly}
                  disabled={finishing}
                  className="font-bold text-amber-900 underline"
                >
                  {finishing ? 'Finishing...' : 'Yes, Finish'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmFinish(false)}
                  className="text-slate-600 hover:underline"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmFinish(true)}
                className="text-xs font-medium text-slate-500 hover:text-red-700 inline-flex items-center gap-1"
              >
                <HiOutlineFlag className="w-4 h-4" />
                End Interview Early
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // ── RESULTS PHASE ──
  const overallScore = interviewResult?.overallScore ?? 0;
  const overallFeedback = interviewResult?.overallFeedback || '';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
      <div className="text-center mb-8">
        <div className="flex justify-center mb-2">
          <AiModeBadge aiPowered={interview?.aiPowered} usedFallback={interview?.usedFallback} />
        </div>
        <h1 className="text-3xl font-bold text-slate-900 mb-1">Interview Complete!</h1>
        <p className="text-sm text-slate-500">
          {interview?.role} · {interview?.experienceLevel}
        </p>
      </div>

      {/* Overall Score */}
      <div className="card text-center mb-8">
        <ScoreRing score={overallScore} label="Overall Score" size={148} suffix="%" />
        {overallFeedback && (
          <p className="text-sm text-slate-600 mt-4 max-w-xl mx-auto leading-relaxed">
            {overallFeedback}
          </p>
        )}
      </div>

      {/* Question Breakdown */}
      <div className="space-y-4 mb-8">
        <h2 className="text-xl font-bold text-slate-900">
          Question-by-Question Transcript ({allFeedback.length})
        </h2>
        {allFeedback.map((fb, idx) => {
          const isOpen = expandedTranscriptIdx === idx;
          const answerText = fb.answer || '';
          const preview =
            answerText.length > 100 ? `${answerText.slice(0, 100)}…` : answerText;
          const ev = fb.evaluation || {};

          return (
            <div key={fb.questionId || idx} className="card space-y-3">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-sm font-semibold text-slate-900 flex-1">
                  Q{idx + 1}: {fb.question}
                </h3>
                <span className={`text-lg font-bold tabular-nums flex-shrink-0 ${getScoreTextClass(fb.score, 10)}`}>
                  {fb.score}/10
                </span>
              </div>

              <p className="text-xs text-slate-500">
                Your answer: &ldquo;{isOpen ? answerText : preview}&rdquo;
              </p>

              <p className="text-sm text-slate-700">{fb.feedback}</p>

              {isOpen && (
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap gap-2 text-xs">
                    {[
                      ['Accuracy', ev.accuracy],
                      ['Clarity', ev.clarity],
                      ['Confidence', ev.confidence],
                      ['Complete', ev.completeness],
                      ['Depth', ev.depth],
                    ]
                      .filter(([, val]) => typeof val === 'number')
                      .map(([lbl, val]) => (
                        <span key={lbl} className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {lbl}: {val}/10
                        </span>
                      ))}
                  </div>

                  {fb.idealAnswerPoints?.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-blue-800 mb-1">Ideal Answer Points:</p>
                      <ul className="list-disc list-inside text-xs text-slate-600 space-y-0.5">
                        {fb.idealAnswerPoints.map((pt, pIdx) => (
                          <li key={pIdx}>{pt}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {fb.sampleAnswer && (
                    <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-line">
                      <p className="font-semibold text-slate-800 mb-1">Sample Answer:</p>
                      {fb.sampleAnswer}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => setExpandedTranscriptIdx(isOpen ? null : idx)}
                className="text-xs font-semibold text-primary-700 hover:underline inline-flex items-center gap-1"
              >
                {isOpen ? 'Collapse details' : 'View full answer & rubric'}
                {isOpen ? <HiOutlineChevronUp className="w-3.5 h-3.5" /> : <HiOutlineChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          );
        })}
      </div>

      {/* Actions */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button type="button" onClick={handleRestart} className="btn-primary flex-1">
          Practice Again
        </button>
        <Link to="/analytics" className="btn-secondary flex-1 text-center">
          View Analytics
        </Link>
        {getResourceId(interview) && (
          confirmDelete ? (
            <div className="flex items-center justify-center gap-2 px-4 py-2 bg-red-50 border border-red-200 rounded-lg text-xs">
              <button type="button" onClick={handleDeleteSession} className="font-bold text-red-700 underline">
                Confirm Delete
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="text-slate-600">
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="btn-secondary text-red-700 border-red-200 hover:bg-red-50 inline-flex items-center justify-center gap-1.5"
              aria-label="Delete interview session"
            >
              <HiOutlineTrash className="w-4 h-4" />
              Delete
            </button>
          )
        )}
      </div>
    </div>
  );
}
