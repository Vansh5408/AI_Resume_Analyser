import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import {
  Play,
  Clock,
  Check,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Mic,
  Square,
  FileText,
  Flag,
  Trash2,
  Code2,
  Server,
  Layers,
  Database,
  Cloud,
  Smartphone,
  Palette,
  Briefcase,
  Target,
  Sparkles,
  Trophy,
  Minus,
  Plus,
  RotateCcw,
  BarChart3,
  CornerDownLeft,
  Radio,
} from 'lucide-react';
import api, { AI_REQUEST_TIMEOUT, getApiErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  ROLES,
  LEVELS,
  FOCUS_OPTIONS,
  QUESTION_COUNTS,
  formatTimer,
  formatDate,
  getScoreTextClass,
  getScoreBarClass,
  getResourceId,
  isValidObjectId,
} from '../constants/options';
import ScoreRing from '../components/ScoreRing';
import SpotlightCard from '../components/SpotlightCard';
import SegmentedControl from '../components/SegmentedControl';
import PageTransition from '../components/PageTransition';
import Spinner from '../components/Spinner';
import ErrorBanner from '../components/ErrorBanner';
import AiModeBadge from '../components/AiModeBadge';

const MIN_ANSWER_LEN = 5;

const ROLE_META = {
  'Frontend Developer': { icon: Code2, desc: 'React, UI systems & web perf' },
  'Backend Developer': { icon: Server, desc: 'APIs, databases & scaling' },
  'Full Stack Developer': { icon: Layers, desc: 'End-to-end architecture' },
  'Data Scientist': { icon: Database, desc: 'ML models, stats & pipelines' },
  'DevOps Engineer': { icon: Cloud, desc: 'CI/CD, containers & SRE' },
  'Mobile Developer': { icon: Smartphone, desc: 'iOS, Android & cross-platform' },
  'UI/UX Designer': { icon: Palette, desc: 'Systems, flows & research' },
  'Product Manager': { icon: Briefcase, desc: 'Strategy, metrics & roadmaps' },
};

const LEVEL_DESC = {
  Fresher: 'Fundamentals & projects',
  '1-2 Years': 'Ownership & execution',
  '3-5 Years': 'Architecture & tradeoffs',
  'Senior (5+)': 'Leadership & scale',
};

const WAVE_BAR_CONFIG = [
  { min: 22, max: 78, duration: 0.55, delay: 0 },
  { min: 30, max: 96, duration: 0.48, delay: 0.08 },
  { min: 18, max: 68, duration: 0.62, delay: 0.16 },
  { min: 34, max: 100, duration: 0.45, delay: 0.04 },
  { min: 24, max: 82, duration: 0.58, delay: 0.12 },
  { min: 28, max: 90, duration: 0.52, delay: 0.2 },
  { min: 20, max: 64, duration: 0.65, delay: 0.1 },
];

function countWords(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getScorePillClass(score, scale = 100) {
  const pct = scale === 10 ? (Number(score) || 0) * 10 : Number(score) || 0;
  if (pct >= 75) {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
  }
  if (pct >= 55) {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
  if (pct >= 35) {
    return 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/25';
  }
  return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25';
}

function getSummaryBadge(score) {
  if (score >= 80) return { label: 'Outstanding Performance', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25' };
  if (score >= 65) return { label: 'Strong Hire Signal', cls: 'bg-teal/15 text-teal border-teal/25' };
  if (score >= 45) return { label: 'Solid Foundation', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25' };
  return { label: 'Growth Opportunity', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25' };
}

function CountdownRing({ elapsed, limit }) {
  const safeLimit = Number(limit) > 0 ? Number(limit) : 120;
  const remaining = safeLimit - elapsed;
  const isOvertime = remaining <= 0;
  const isCritical = !isOvertime && remaining <= 10;
  const isWarning = !isOvertime && !isCritical && remaining <= 30;

  const progress = isOvertime ? 1 : Math.min(1, Math.max(0, elapsed / safeLimit));
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress);

  const colorClass = isOvertime || isCritical
    ? 'text-rose-500'
    : isWarning
      ? 'text-amber-500'
      : 'text-brand';

  const containerClass = isOvertime || isCritical
    ? 'border-rose-500/35 bg-rose-500/10'
    : isWarning
      ? 'border-amber-500/35 bg-amber-500/10'
      : 'border-subtle bg-surface';

  return (
    <div
      className={`flex items-center gap-2.5 px-3 py-1.5 rounded-xl border transition-colors ${containerClass}`}
      title={`Elapsed: ${formatTimer(elapsed)} · Suggested: ${formatTimer(safeLimit)}`}
    >
      <div className="relative w-9 h-9 flex items-center justify-center flex-shrink-0">
        <svg className="w-9 h-9 -rotate-90" viewBox="0 0 40 40" aria-hidden="true">
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            className="text-surface-2 opacity-80"
          />
          <circle
            cx="20"
            cy="20"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            className={`transition-all duration-700 ${colorClass}`}
          />
        </svg>
        <Clock className={`w-3.5 h-3.5 absolute ${colorClass}`} />
      </div>
      <div className="leading-none">
        <p className={`font-mono text-sm font-bold tabular-nums ${colorClass} ${isOvertime ? 'animate-pulse' : ''}`}>
          {isOvertime ? `+${formatTimer(Math.abs(remaining))}` : formatTimer(remaining)}
        </p>
        <p className="text-[10px] font-mono text-ink-muted mt-0.5 tabular-nums">
          {isOvertime ? 'over target' : `${formatTimer(elapsed)} used`}
        </p>
      </div>
    </div>
  );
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
  const [selectedResumeId, setSelectedResumeId] = useState(() => {
    const raw = searchParams.get('analysisId') || '';
    return isValidObjectId(raw) ? raw : '';
  });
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
  const [deleting, setDeleting] = useState(false);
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

    if (!isValidObjectId(routeId)) {
      setInterview(null);
      setAllFeedback([]);
      setInterviewResult(null);
      setFeedback(null);
      setPhase('setup');
      setLoadingSession(false);
      setError('Invalid interview session identifier.');
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setLoadingSession(true);
    setError('');

    api
      .get(`/interview/${encodeURIComponent(routeId)}`, { signal: controller.signal })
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
        setInterview(null);
        setAllFeedback([]);
        setInterviewResult(null);
        setFeedback(null);
        setPhase('setup');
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
      if (selectedResumeId && isValidObjectId(selectedResumeId)) {
        payload.resumeAnalysisId = selectedResumeId;
      }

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
      setConfirmDelete(false);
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

  const handleAnswerKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (!evaluating && answer.trim().length >= MIN_ANSWER_LEN) {
        handleSubmitAnswer();
      }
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
    if (!isValidObjectId(id)) return;
    stopSpeech();
    setFinishing(true);
    try {
      const res = await api.post(`/interview/${encodeURIComponent(id)}/finish`);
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
    if (!isValidObjectId(id) || deleting) return;
    setDeleting(true);
    try {
      await api.delete(`/interview/${encodeURIComponent(id)}`);
      toast.success('Interview deleted.');
      handleRestart();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete interview.'));
    } finally {
      setDeleting(false);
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

  const stepQuestionCount = (delta) => {
    const min = QUESTION_COUNTS[0];
    const max = QUESTION_COUNTS[QUESTION_COUNTS.length - 1];
    setQuestionCount((prev) => Math.min(max, Math.max(min, prev + delta)));
  };

  if (loadingSession) {
    return (
      <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center gap-4 px-4">
        <div className="relative">
          <div className="absolute inset-0 rounded-full bg-brand/20 blur-xl animate-pulse" />
          <div className="relative w-14 h-14 rounded-2xl bg-surface border border-subtle flex items-center justify-center">
            <Spinner size="lg" label="Loading interview session" />
          </div>
        </div>
        <div className="text-center">
          <p className="font-display text-sm font-semibold text-ink">Loading Focus Studio</p>
          <p className="text-xs text-ink-muted mt-0.5">Restoring your interview session...</p>
        </div>
      </div>
    );
  }

  // ── SETUP PHASE ──
  if (phase === 'setup') {
    const activeFocusMeta = FOCUS_OPTIONS.find((opt) => opt.value === focus);
    const minCount = QUESTION_COUNTS[0];
    const maxCount = QUESTION_COUNTS[QUESTION_COUNTS.length - 1];
    const selectedResume = resumes.find((r) => getResourceId(r) === selectedResumeId);

    return (
      <PageTransition className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand/10 border border-brand/20 text-[11px] font-semibold text-brand">
              <Sparkles className="w-3 h-3" />
              <span>Immersive Focus Studio</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              AI Interview Simulator
            </h1>
            <p className="text-sm text-ink-muted">
              Configure a distraction-free mock interview — standard or tailored directly to an analyzed resume.
            </p>
          </div>
          {routeId && (
            <button type="button" onClick={handleRestart} className="btn-secondary !py-2 text-xs self-start">
              Reset Studio
            </button>
          )}
        </div>

        <ErrorBanner message={error} />

        <div className="surface-card p-5 sm:p-7 space-y-8">
          {/* Role Selection — 4-col desktop grid */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-ink flex items-center gap-2">
                <Target className="w-4 h-4 text-brand" />
                Target Job Role
              </span>
              {role && (
                <span className="text-[11px] font-mono text-brand bg-brand/10 border border-brand/20 px-2 py-0.5 rounded-full">
                  Selected: {role}
                </span>
              )}
            </div>
            <div
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
              role="radiogroup"
              aria-label="Select job role"
            >
              {ROLES.map((r) => {
                const meta = ROLE_META[r] || { icon: Briefcase, desc: 'Role-specific rubric' };
                const Icon = meta.icon;
                const active = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setRole(r)}
                    className={`group relative text-left p-3.5 rounded-xl border transition-all duration-200 ${
                      active
                        ? 'border-brand bg-brand/10 shadow-[0_0_24px_-6px_rgba(129,140,248,0.45)] ring-1 ring-brand/40'
                        : 'border-subtle bg-surface-2/40 hover:border-strong hover:bg-surface-2'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <div
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors ${
                          active
                            ? 'bg-brand text-white border-brand'
                            : 'bg-surface border-subtle text-ink-2 group-hover:text-brand'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      {active && (
                        <span className="w-5 h-5 rounded-full bg-brand text-white flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <p className={`text-sm font-semibold leading-tight ${active ? 'text-ink' : 'text-ink-2'}`}>
                      {r}
                    </p>
                    <p className="text-[11px] text-ink-muted mt-1 leading-snug">{meta.desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Experience Level Pill Selector */}
          <section className="space-y-3">
            <span className="block font-display text-sm font-bold text-ink">Experience Level</span>
            <div
              className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
              role="radiogroup"
              aria-label="Select experience level"
            >
              {LEVELS.map((l) => {
                const active = level === l;
                return (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLevel(l)}
                    className={`p-3 rounded-xl border text-center transition-all ${
                      active
                        ? 'border-teal bg-teal/15 text-ink shadow-[0_0_20px_-6px_rgba(45,212,191,0.4)] ring-1 ring-teal/35'
                        : 'border-subtle bg-surface-2/40 text-ink-2 hover:border-strong hover:bg-surface-2'
                    }`}
                  >
                    <p className={`text-sm font-semibold ${active ? 'text-teal' : 'text-ink'}`}>{l}</p>
                    <p className="text-[11px] text-ink-muted mt-0.5">{LEVEL_DESC[l] || ''}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Focus SegmentedControl + Tactile Question Stepper */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
            <section className="space-y-3">
              <span className="block font-display text-sm font-bold text-ink">Interview Focus</span>
              <SegmentedControl
                layoutId="interview-focus-seg"
                value={focus}
                onChange={setFocus}
                options={FOCUS_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                }))}
              />
              {activeFocusMeta && (
                <p className="text-xs text-ink-muted pl-1">{activeFocusMeta.desc}</p>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold text-ink">Question Count</span>
                <span className="text-[11px] font-mono text-ink-muted">
                  ~{Math.round(questionCount * 2.5)} min session
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 p-2 rounded-xl bg-surface-2/60 border border-subtle">
                <button
                  type="button"
                  onClick={() => stepQuestionCount(-1)}
                  disabled={questionCount <= minCount}
                  aria-label="Decrease question count"
                  className="w-10 h-10 rounded-lg bg-surface border border-subtle flex items-center justify-center text-ink hover:border-brand/50 hover:text-brand disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-2xl font-bold text-ink tabular-nums w-7 text-center">
                    {questionCount}
                  </span>
                  <div className="hidden sm:flex items-center gap-1.5" role="group" aria-label="Quick select question count">
                    {QUESTION_COUNTS.map((count) => (
                      <button
                        key={count}
                        type="button"
                        aria-pressed={questionCount === count}
                        onClick={() => setQuestionCount(count)}
                        className={`w-7 h-7 rounded-md font-mono text-xs font-semibold transition-all ${
                          questionCount === count
                            ? 'bg-brand text-white shadow-sm'
                            : 'bg-surface/60 text-ink-muted hover:text-ink border border-subtle'
                        }`}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => stepQuestionCount(1)}
                  disabled={questionCount >= maxCount}
                  aria-label="Increase question count"
                  className="w-10 h-10 rounded-lg bg-surface border border-subtle flex items-center justify-center text-ink hover:border-brand/50 hover:text-brand disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </section>
          </div>

          {/* Optional Resume-Tailored Selector Cards */}
          <section className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-ink flex items-center gap-2">
                <FileText className="w-4 h-4 text-brand" />
                Resume-Tailored Mode
                <span className="text-[11px] font-normal text-ink-muted">(Optional)</span>
              </span>
              {selectedResume && (
                <button
                  type="button"
                  onClick={() => setSelectedResumeId('')}
                  className="text-xs font-medium text-ink-muted hover:text-ink transition-colors"
                >
                  Clear selection
                </button>
              )}
            </div>

            {resumes.length === 0 ? (
              <div className="p-4 rounded-xl bg-surface-2/40 border border-dashed border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-ink">Standard Role Interview Active</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Analyze a PDF resume first to unlock questions targeted to your exact skill gaps.
                  </p>
                </div>
                <Link to="/resume-analyzer" className="btn-secondary !py-1.5 !px-3 text-xs self-start sm:self-auto whitespace-nowrap">
                  Analyze Resume
                </Link>
              </div>
            ) : (
              <div
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1"
                role="radiogroup"
                aria-label="Select optional resume for tailored interview"
              >
                <button
                  type="button"
                  aria-pressed={!selectedResumeId}
                  onClick={() => setSelectedResumeId('')}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    !selectedResumeId
                      ? 'border-brand bg-brand/10 ring-1 ring-brand/35'
                      : 'border-subtle bg-surface-2/40 hover:border-strong hover:bg-surface-2'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-ink">Standard Interview</span>
                    {!selectedResumeId && <CheckCircle2 className="w-4 h-4 text-brand flex-shrink-0" />}
                  </div>
                  <p className="text-[11px] text-ink-muted">Curated questions for your selected role &amp; level.</p>
                </button>

                {resumes.map((r) => {
                  const rid = getResourceId(r);
                  const active = selectedResumeId === rid;
                  return (
                    <button
                      key={rid}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedResumeId(active ? '' : rid)}
                      className={`text-left p-3 rounded-xl border transition-all ${
                        active
                          ? 'border-brand bg-brand/10 ring-1 ring-brand/35 shadow-[0_0_20px_-8px_rgba(129,140,248,0.45)]'
                          : 'border-subtle bg-surface-2/40 hover:border-strong hover:bg-surface-2'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-ink truncate" title={r.fileName}>
                          {r.fileName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border flex-shrink-0 tabular-nums ${getScorePillClass(
                            r.atsScore
                          )}`}
                        >
                          {r.atsScore}%
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-muted truncate">
                        Tailored · {formatDate(r.createdAt)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Launch Summary & CTA */}
          <div className="pt-5 border-t border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="px-2.5 py-1 rounded-full bg-surface-2 border border-subtle font-medium text-ink-2">
                {role || 'Pick a role'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-surface-2 border border-subtle font-medium text-ink-2">
                {level || 'Pick level'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-surface-2 border border-subtle font-mono capitalize">
                {focus} · {questionCount} Qs
              </span>
              {selectedResume && (
                <span className="px-2.5 py-1 rounded-full bg-brand/15 text-brand border border-brand/25 font-medium">
                  Resume-Tailored
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleStart}
              disabled={loading || !role || !level}
              className="btn-primary py-3 px-7 text-sm font-semibold inline-flex items-center justify-center gap-2 flex-shrink-0"
            >
              {loading ? (
                <>
                  <Spinner size="sm" light label="Generating interview questions" />
                  <span>Generating Studio...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start {selectedResumeId ? 'Tailored ' : ''}Interview</span>
                </>
              )}
            </button>
          </div>
        </div>
      </PageTransition>
    );
  }

  // ── INTERVIEW PHASE ──
  if (phase === 'interview') {
    const questions = interview?.questions || [];
    const question = questions[currentQ];
    if (!question) {
      return (
        <div className="max-w-3xl mx-auto px-4 py-12 text-center space-y-4">
          <ErrorBanner message="No active question found for this session." />
          <button type="button" onClick={handleRestart} className="btn-primary">
            Back to Setup
          </button>
        </div>
      );
    }

    const hasSpeechSupport =
      typeof window !== 'undefined' &&
      Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    const words = countWords(answer);
    const charLen = answer.trim().length;
    const evalData = feedback?.evaluation || {};
    const suggestedLimit = Number(question.timeLimit) > 0 ? Number(question.timeLimit) : 120;
    const remaining = suggestedLimit - timer;
    const timerBarPct = Math.min(100, Math.max(0, (timer / suggestedLimit) * 100));
    const timerBarColor =
      remaining <= 10 ? 'bg-rose-500' : remaining <= 30 ? 'bg-amber-500' : 'bg-brand';

    return (
      <PageTransition className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5">
        {/* Studio Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold text-ink truncate">
                {interview.role}
              </h1>
              {interview.mode === 'resume-tailored' && (
                <span className="px-2 py-0.5 rounded-full bg-brand/15 text-brand border border-brand/25 text-[11px] font-semibold">
                  Resume-Tailored
                </span>
              )}
              <AiModeBadge aiPowered={interview.aiPowered} usedFallback={interview.usedFallback} />
            </div>
            <p className="text-xs text-ink-muted capitalize">
              {interview.experienceLevel} · {interview.focus || 'mixed'} focus
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-shrink-0">
            <CountdownRing elapsed={timer} limit={suggestedLimit} />
            <span className="px-3 py-2 rounded-xl bg-brand/15 border border-brand/25 text-brand font-mono text-xs font-bold tabular-nums">
              {currentQ + 1} / {questions.length}
            </span>
          </div>
        </div>

        {/* Pill Segment Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center gap-2" role="progressbar" aria-valuenow={currentQ + (feedback ? 1 : 0)} aria-valuemin={0} aria-valuemax={questions.length} aria-label="Interview progress">
            {questions.map((q, idx) => {
              const isDone = idx < currentQ || (idx === currentQ && Boolean(feedback));
              const isCurrent = idx === currentQ && !feedback;
              return (
                <div
                  key={q.id || q._id || idx}
                  className={`h-2 rounded-full transition-all duration-500 ${
                    isCurrent
                      ? 'flex-[1.6] bg-brand shadow-[0_0_12px_rgba(129,140,248,0.6)]'
                      : isDone
                        ? 'flex-1 bg-emerald-500/85'
                        : 'flex-1 bg-surface-2 border border-subtle'
                  }`}
                />
              );
            })}
          </div>
          {!feedback && (
            <div className="w-full h-1 rounded-full bg-surface-2 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-700 ${timerBarColor}`}
                style={{ width: `${timerBarPct}%` }}
              />
            </div>
          )}
        </div>

        {/* Focused Question Card */}
        <AnimatePresence mode="wait">
          <motion.div
            key={question.id || question._id || currentQ}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.25 }}
          >
            <SpotlightCard spotlightColor="rgba(129, 140, 248, 0.12)">
              <div className="p-6 sm:p-7 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
                      question.type === 'technical'
                        ? 'bg-brand/15 text-brand border-brand/25'
                        : question.type === 'behavioral'
                          ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/25'
                          : 'bg-teal/15 text-teal border-teal/25'
                    }`}
                  >
                    {question.type}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border capitalize ${
                      question.difficulty === 'hard'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25'
                        : question.difficulty === 'medium'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                    }`}
                  >
                    {question.difficulty}
                  </span>
                  {question.timeLimit && (
                    <span className="text-[11px] font-mono text-ink-muted ml-auto">
                      Suggested: ~{question.timeLimit}s
                    </span>
                  )}
                </div>

                <h2 className="font-display text-lg sm:text-2xl font-semibold text-ink leading-snug tracking-tight">
                  {question.question}
                </h2>

                {question.expectedTopics?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[11px] font-medium text-ink-muted mr-1">Target signals:</span>
                    {question.expectedTopics.map((topic) => (
                      <span
                        key={topic}
                        className="px-2.5 py-0.5 rounded-full bg-surface-2 border border-subtle text-ink-2 text-[11px]"
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </SpotlightCard>
          </motion.div>
        </AnimatePresence>

        {/* Answer Editor or Celebratory Evaluation Feedback */}
        <AnimatePresence mode="wait">
          {!feedback ? (
            <motion.div
              key="answer-editor"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className="surface-card p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <label htmlFor="interview-answer" className="font-display text-sm font-bold text-ink">
                    Your Answer
                  </label>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-2 border border-subtle text-[10px] font-mono text-ink-muted">
                    Ctrl + <CornerDownLeft className="w-2.5 h-2.5" /> Enter
                  </span>
                </div>

                {hasSpeechSupport && (
                  <button
                    type="button"
                    onClick={toggleSpeechToText}
                    disabled={evaluating}
                    aria-pressed={isListening}
                    className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                      isListening
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border-rose-500/40 shadow-[0_0_20px_-6px_rgba(244,63,94,0.6)]'
                        : 'bg-surface-2 text-ink-2 hover:text-ink border-subtle hover:border-strong'
                    }`}
                  >
                    {isListening ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Stop Recording</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        <span>Voice Input</span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {/* Animated Live Audio Waveform Equalizer */}
              <AnimatePresence>
                {isListening && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="px-4 py-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Radio className="w-4 h-4 text-rose-500 animate-pulse flex-shrink-0" />
                        <p className="text-xs font-medium text-rose-700 dark:text-rose-300 truncate">
                          Listening live — speech appends cleanly to your text below.
                        </p>
                      </div>
                      <div className="flex items-center gap-1 h-6 flex-shrink-0" aria-hidden="true">
                        {WAVE_BAR_CONFIG.map((bar, idx) => (
                          <motion.span
                            key={idx}
                            className="w-1 rounded-full bg-rose-500"
                            animate={{ height: [`${bar.min}%`, `${bar.max}%`, `${bar.min}%`] }}
                            transition={{
                              duration: bar.duration,
                              repeat: Infinity,
                              repeatType: 'mirror',
                              ease: 'easeInOut',
                              delay: bar.delay,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <textarea
                id="interview-answer"
                maxLength={10000}
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                onKeyDown={handleAnswerKeyDown}
                placeholder="Write or dictate a structured, specific answer. For behavioral questions, try STAR (Situation, Task, Action, Result) with concrete metrics."
                rows={8}
                className="input-field resize-y text-sm leading-relaxed"
                disabled={evaluating}
              />

              {hasSpeechSupport && (
                <p className="text-[11px] text-ink-muted">
                  Privacy note: Voice Input uses your browser&apos;s built-in speech recognition, which may process microphone audio through your browser vendor&apos;s speech service.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-ink-muted tabular-nums">
                  <span>
                    {words} {words === 1 ? 'word' : 'words'}
                  </span>
                  <span className="opacity-40">·</span>
                  <span>{charLen} chars</span>
                  {charLen > 0 && charLen < MIN_ANSWER_LEN ? (
                    <span className="font-sans text-amber-600 dark:text-amber-400">
                      Min {MIN_ANSWER_LEN} characters required
                    </span>
                  ) : charLen >= MIN_ANSWER_LEN ? (
                    <span className="font-sans inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Ready to evaluate
                    </span>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleSubmitAnswer}
                  disabled={evaluating || charLen < MIN_ANSWER_LEN}
                  className="btn-primary py-2.5 px-6 text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
                >
                  {evaluating ? (
                    <>
                      <Spinner size="sm" light label="Evaluating answer" />
                      <span>Evaluating Answer...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Submit Answer</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="evaluation-feedback"
              initial={{ opacity: 0, y: 14, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="surface-card p-6 sm:p-7 space-y-6 border-brand/25 relative overflow-hidden"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-brand/10 blur-3xl"
              />

              <div className="relative flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-brand/15 border border-brand/25 text-brand flex items-center justify-center">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink leading-tight">
                      Answer Evaluation
                    </h3>
                    <p className="text-xs text-ink-muted">Scored across 5 interview dimensions</p>
                  </div>
                </div>
                <AiModeBadge aiPowered={feedback.aiPowered} usedFallback={feedback.usedFallback} />
              </div>

              {/* Celebratory Glowing Overall + 5-Axis ScoreRings */}
              <div className="relative grid grid-cols-1 md:grid-cols-12 gap-5 items-center p-4 sm:p-5 rounded-2xl bg-surface-2/60 border border-subtle">
                <div className="md:col-span-3 flex flex-col items-center justify-center md:border-r md:border-subtle md:pr-4">
                  <div className="relative">
                    <div
                      aria-hidden="true"
                      className="absolute inset-2 rounded-full bg-brand/15 blur-xl"
                    />
                    <ScoreRing
                      score={(feedback.score ?? 0) * 10}
                      label="Overall"
                      size={108}
                    />
                  </div>
                </div>

                <div className="md:col-span-9 grid grid-cols-2 sm:grid-cols-5 gap-3 justify-items-center">
                  <ScoreRing score={(evalData.accuracy ?? 0) * 10} label="Accuracy" size={76} />
                  <ScoreRing score={(evalData.clarity ?? 0) * 10} label="Clarity" size={76} />
                  <ScoreRing score={(evalData.confidence ?? 0) * 10} label="Confidence" size={76} />
                  <ScoreRing score={(evalData.completeness ?? 0) * 10} label="Completeness" size={76} />
                  <ScoreRing
                    score={(evalData.depth ?? evalData.completeness ?? 0) * 10}
                    label="Depth"
                    size={76}
                  />
                </div>
              </div>

              {/* Narrative Feedback */}
              <div className="p-4 sm:p-5 rounded-xl bg-surface-2/50 border border-subtle">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted mb-1.5">
                  Reviewer Feedback
                </p>
                <p className="text-sm text-ink-2 leading-relaxed">{feedback.feedback}</p>
              </div>

              {/* Structured Ideal Points & Improvement Tips */}
              {(feedback.idealAnswerPoints?.length > 0 || feedback.improvementTips?.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {feedback.idealAnswerPoints?.length > 0 && (
                    <div className="p-4 rounded-xl bg-teal/10 border border-teal/20 space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-teal flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        Ideal Answer Points
                      </h4>
                      <ul className="space-y-1.5 text-xs text-ink-2 leading-relaxed">
                        {feedback.idealAnswerPoints.map((pt, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-teal mt-1.5 flex-shrink-0" />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {feedback.improvementTips?.length > 0 && (
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300 flex items-center gap-1.5">
                        <Lightbulb className="w-4 h-4" />
                        Improvement Tips
                      </h4>
                      <ul className="space-y-1.5 text-xs text-ink-2 leading-relaxed">
                        {feedback.improvementTips.map((tip, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 flex-shrink-0" />
                            <span>{tip}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {/* Collapsible Model Answer Reveal */}
              {feedback.sampleAnswer && (
                <div className="rounded-xl border border-subtle overflow-hidden bg-surface-2/40">
                  <button
                    type="button"
                    onClick={() => setShowSampleAnswer((prev) => !prev)}
                    aria-expanded={showSampleAnswer}
                    className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-ink hover:bg-surface-2 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-brand" />
                      Model High-Scoring Answer
                    </span>
                    {showSampleAnswer ? (
                      <ChevronUp className="w-4 h-4 text-ink-muted" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-ink-muted" />
                    )}
                  </button>
                  <AnimatePresence initial={false}>
                    {showSampleAnswer && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 py-4 border-t border-subtle bg-surface text-xs text-ink-2 leading-relaxed whitespace-pre-line">
                          {feedback.sampleAnswer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {!feedback.interviewCompleted ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="btn-primary w-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <span>Next Question</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setPhase('results')}
                  className="btn-success w-full py-3 text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <span>View Final Summary</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Bottom Session Controls: End Early & Delete */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          {getResourceId(interview) ? (
            confirmDelete ? (
              <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs">
                <span className="text-rose-700 dark:text-rose-300 font-medium">
                  Delete this session permanently?
                </span>
                <button
                  type="button"
                  onClick={handleDeleteSession}
                  disabled={deleting}
                  className="font-bold text-rose-600 dark:text-rose-300 underline disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  disabled={deleting}
                  className="text-ink-muted hover:text-ink disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="btn-ghost !py-1.5 !px-2.5 text-xs text-ink-muted hover:text-rose-500 inline-flex items-center gap-1.5"
                aria-label="Delete interview session"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Session</span>
              </button>
            )
          ) : (
            <span />
          )}

          {allFeedback.length > 0 && !feedback?.interviewCompleted && (
            confirmFinish ? (
              <div className="flex flex-wrap items-center gap-2.5 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs">
                <span className="text-amber-700 dark:text-amber-300 font-medium">
                  Finish early using {allFeedback.length} answered{' '}
                  {allFeedback.length === 1 ? 'question' : 'questions'}?
                </span>
                <button
                  type="button"
                  onClick={handleFinishEarly}
                  disabled={finishing}
                  className="font-bold text-amber-700 dark:text-amber-300 underline"
                >
                  {finishing ? 'Finishing...' : 'Yes, Finish'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmFinish(false)}
                  className="text-ink-muted hover:text-ink"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmFinish(true)}
                className="btn-ghost !py-1.5 !px-2.5 text-xs text-ink-muted hover:text-amber-500 inline-flex items-center gap-1.5"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>End Interview Early</span>
              </button>
            )
          )}
        </div>
      </PageTransition>
    );
  }

  // ── RESULTS / SUMMARY PHASE ──
  const overallScore = interviewResult?.overallScore ?? 0;
  const overallFeedback = interviewResult?.overallFeedback || '';
  const summaryBadge = getSummaryBadge(overallScore);

  const axisSummary = ['accuracy', 'clarity', 'confidence', 'completeness', 'depth'].map((key) => {
    const vals = allFeedback
      .map((item) => item.evaluation?.[key])
      .filter((v) => typeof v === 'number');
    const avg = vals.length > 0 ? Math.round((vals.reduce((s, n) => s + n, 0) / vals.length) * 10) / 10 : null;
    return { key, label: key.charAt(0).toUpperCase() + key.slice(1), avg };
  }).filter((axis) => axis.avg !== null);

  return (
    <PageTransition className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-8">
      {/* Trophy Hero Card */}
      <SpotlightCard
        spotlightColor="rgba(129, 140, 248, 0.18)"
        className="bg-gradient-to-br from-brand/15 via-surface to-teal/10 border-brand/25"
      >
        <div className="relative p-7 sm:p-10 text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-brand/15 blur-3xl"
          />

          <div className="relative flex flex-col items-center">
            <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/25 text-xs font-semibold">
                <Trophy className="w-3.5 h-3.5" />
                Session Complete
              </span>
              <AiModeBadge aiPowered={interview?.aiPowered} usedFallback={interview?.usedFallback} />
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink tracking-tight">
              Interview Summary
            </h1>
            <p className="text-sm text-ink-muted mt-1.5">
              {interview?.role} · {interview?.experienceLevel}
              {interview?.mode === 'resume-tailored' ? ' · Resume-Tailored' : ''}
            </p>

            <div className="relative my-7">
              <div
                aria-hidden="true"
                className="absolute inset-4 rounded-full bg-brand/20 blur-2xl"
              />
              <ScoreRing
                score={overallScore}
                label="Overall Score"
                size={168}
                suffix="%"
              />
            </div>

            <span
              className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold border mb-3 ${summaryBadge.cls}`}
            >
              {summaryBadge.label}
            </span>

            {overallFeedback && (
              <p className="text-sm text-ink-2 max-w-2xl leading-relaxed">{overallFeedback}</p>
            )}

            {axisSummary.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 w-full mt-7 pt-6 border-t border-subtle">
                {axisSummary.map((axis) => (
                  <div
                    key={axis.key}
                    className="p-2.5 rounded-xl bg-surface-2/60 border border-subtle text-center"
                  >
                    <p className="text-[11px] text-ink-muted">{axis.label}</p>
                    <p className={`font-mono text-base font-bold tabular-nums mt-0.5 ${getScoreTextClass(axis.avg, 10)}`}>
                      {axis.avg}/10
                    </p>
                    <div className="w-full h-1 rounded-full bg-surface mt-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${getScoreBarClass(axis.avg, 10)}`}
                        style={{ width: `${Math.min(100, Math.max(0, axis.avg * 10))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </SpotlightCard>

      {/* Q-by-Q Expandable Accordion Timeline */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-ink tracking-tight">
            Question-by-Question Timeline
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-surface-2 border border-subtle text-xs font-mono text-ink-muted tabular-nums">
            {allFeedback.length} answered
          </span>
        </div>

        <div className="relative pl-6 sm:pl-8 space-y-4 before:absolute before:left-[11px] sm:before:left-[13px] before:top-3 before:bottom-3 before:w-px before:bg-subtle">
          {allFeedback.map((fb, idx) => {
            const isOpen = expandedTranscriptIdx === idx;
            const answerText = fb.answer || '';
            const preview = answerText.length > 130 ? `${answerText.slice(0, 130)}…` : answerText;
            const ev = fb.evaluation || {};
            const dotClass =
              (fb.score ?? 0) >= 7.5
                ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.55)]'
                : (fb.score ?? 0) >= 5.5
                  ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.55)]'
                  : 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.55)]';

            return (
              <div key={fb.questionId || idx} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[18px] sm:-left-[23px] top-6 w-3 h-3 rounded-full ring-4 ring-canvas ${dotClass}`}
                />

                <div className="surface-card overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setExpandedTranscriptIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full text-left p-5 hover:bg-surface-2/40 transition-colors space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-bold text-brand">
                            Q{idx + 1}
                          </span>
                          {fb.type && (
                            <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-subtle text-[10px] font-medium text-ink-muted capitalize">
                              {fb.type}
                            </span>
                          )}
                          {fb.difficulty && (
                            <span className="px-2 py-0.5 rounded-full bg-surface-2 border border-subtle text-[10px] font-medium text-ink-muted capitalize">
                              {fb.difficulty}
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-sm sm:text-base font-semibold text-ink leading-snug">
                          {fb.question}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2.5 flex-shrink-0">
                        <span
                          className={`px-2.5 py-1 rounded-full font-mono text-xs font-bold tabular-nums border ${getScorePillClass(
                            fb.score,
                            10
                          )}`}
                        >
                          {fb.score}/10
                        </span>
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-ink-muted" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-ink-muted" />
                        )}
                      </div>
                    </div>

                    {!isOpen && (
                      <p className="text-xs text-ink-muted line-clamp-2">
                        &ldquo;{preview}&rdquo;
                      </p>
                    )}
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="px-5 pb-5 pt-2 border-t border-subtle space-y-4">
                          <div className="p-3.5 rounded-xl bg-surface-2/60 border border-subtle">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted mb-1">
                              Your Transcript
                            </p>
                            <p className="text-xs text-ink-2 leading-relaxed whitespace-pre-line">
                              {answerText}
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            {[
                              ['Accuracy', ev.accuracy],
                              ['Clarity', ev.clarity],
                              ['Confidence', ev.confidence],
                              ['Complete', ev.completeness],
                              ['Depth', ev.depth],
                            ]
                              .filter(([, val]) => typeof val === 'number')
                              .map(([lbl, val]) => (
                                <span
                                  key={lbl}
                                  className="px-2.5 py-1 rounded-lg bg-surface-2 border border-subtle text-[11px] font-mono text-ink-2"
                                >
                                  {lbl}: <strong className={getScoreTextClass(val, 10)}>{val}/10</strong>
                                </span>
                              ))}
                          </div>

                          {fb.feedback && (
                            <p className="text-sm text-ink-2 leading-relaxed">{fb.feedback}</p>
                          )}

                          {fb.improvementTips?.length > 0 && (
                            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-300 mb-1.5">
                                Improvement Tips
                              </p>
                              <ul className="space-y-1 text-xs text-ink-2 list-disc list-inside">
                                {fb.improvementTips.map((tip, tIdx) => (
                                  <li key={tIdx}>{tip}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {fb.idealAnswerPoints?.length > 0 && (
                            <div className="p-3.5 rounded-xl bg-teal/10 border border-teal/20">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-teal mb-1.5">
                                Ideal Answer Points
                              </p>
                              <ul className="space-y-1 text-xs text-ink-2 list-disc list-inside">
                                {fb.idealAnswerPoints.map((pt, pIdx) => (
                                  <li key={pIdx}>{pt}</li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {fb.sampleAnswer && (
                            <div className="p-3.5 rounded-xl bg-surface-2/40 border border-subtle text-xs text-ink-2 whitespace-pre-line leading-relaxed">
                              <p className="font-semibold text-ink mb-1">Model Answer</p>
                              {fb.sampleAnswer}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Summary Actions */}
      <div className="flex flex-col sm:flex-row gap-3 pt-2">
        <button
          type="button"
          onClick={handleRestart}
          className="btn-primary flex-1 py-3 inline-flex items-center justify-center gap-2 text-sm"
        >
          <RotateCcw className="w-4 h-4" />
          <span>New Interview</span>
        </button>
        <Link
          to="/analytics"
          className="btn-secondary flex-1 py-3 inline-flex items-center justify-center gap-2 text-sm"
        >
          <BarChart3 className="w-4 h-4 text-brand" />
          <span>View Analytics</span>
        </Link>
        {getResourceId(interview) && (
          confirmDelete ? (
            <div className="flex items-center justify-center gap-3 px-4 py-2.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs">
              <button
                type="button"
                onClick={handleDeleteSession}
                disabled={deleting}
                className="font-bold text-rose-600 dark:text-rose-300 underline disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={deleting}
                className="text-ink-muted hover:text-ink disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="btn-danger !py-3 !px-5 text-sm inline-flex items-center justify-center gap-1.5"
              aria-label="Delete interview session"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          )
        )}
      </div>
    </PageTransition>
  );
}
