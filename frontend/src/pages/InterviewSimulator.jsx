import { useState, useEffect, useRef, useCallback } from 'react';
import toast from 'react-hot-toast';
import api from '../services/api';
import ScoreRing from '../components/ScoreRing';
import { HiOutlinePlay, HiOutlineClock, HiOutlineCheck, HiOutlineChevronRight, HiOutlineLightBulb, HiOutlineMicrophone, HiOutlineStop } from 'react-icons/hi';

const ROLES = [
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'Data Scientist',
  'DevOps Engineer',
  'Mobile Developer',
  'UI/UX Designer',
  'Product Manager',
];

const LEVELS = ['Fresher', '1-2 Years', '3-5 Years', 'Senior (5+)'];

export default function InterviewSimulator() {
  const [phase, setPhase] = useState('setup'); // setup | interview | results
  const [role, setRole] = useState('');
  const [level, setLevel] = useState('');
  const [loading, setLoading] = useState(false);

  // Interview state
  const [interview, setInterview] = useState(null);
  const [currentQ, setCurrentQ] = useState(0);
  const [answer, setAnswer] = useState('');
  const [timer, setTimer] = useState(0);
  const [evaluating, setEvaluating] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [allFeedback, setAllFeedback] = useState([]);
  const [interviewResult, setInterviewResult] = useState(null); // stores final overall score/feedback
  const timerRef = useRef(null);

  // Speech-to-text state
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef(null);

  // Speech-to-text setup
  const initSpeechRecognition = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setAnswer(transcript);
    };

    recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      setIsListening(false);
      if (event.error === 'not-allowed') {
        toast.error('Microphone access denied. Please allow microphone access.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    return recognition;
  }, []);

  const toggleSpeechToText = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    if (!recognitionRef.current) {
      recognitionRef.current = initSpeechRecognition();
    }

    if (!recognitionRef.current) {
      toast.error('Speech recognition is not supported in your browser. Try Chrome.');
      return;
    }

    try {
      recognitionRef.current.start();
      setIsListening(true);
      toast.success('Listening... Speak your answer');
    } catch (err) {
      toast.error('Failed to start speech recognition');
    }
  };

  // Timer logic
  useEffect(() => {
    if (phase === 'interview' && !feedback) {
      timerRef.current = setInterval(() => setTimer((t) => t + 1), 1000);
    }
    return () => {
      clearInterval(timerRef.current);
      timerRef.current = null;
    };
  }, [phase, currentQ, feedback]);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const formatTime = (s) => `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

  // Start interview
  const handleStart = async () => {
    if (!role || !level) return toast.error('Please select role and experience level');

    setLoading(true);
    try {
      const res = await api.post('/interview/start', { role, experienceLevel: level });
      setInterview(res.data.data);
      setCurrentQ(0);
      setTimer(0);
      setAllFeedback([]);
      setInterviewResult(null);
      setPhase('interview');
      toast.success('Interview started! Good luck!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to start interview');
    } finally {
      setLoading(false);
    }
  };

  // Submit answer
  const handleSubmitAnswer = async () => {
    if (!answer.trim()) return toast.error('Please type your answer');

    // Stop speech recognition if active
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
    }

    clearInterval(timerRef.current);
    timerRef.current = null;
    setEvaluating(true);
    setFeedback(null);

    try {
      const question = interview.questions[currentQ];
      const res = await api.post('/interview/evaluate', {
        interviewId: interview.id,
        questionId: question.id,
        answer,
        timeSpent: timer,
      });

      const fb = res.data.data;
      setFeedback(fb);
      setAllFeedback((prev) => [...prev, { question: question.question, answer, ...fb }]);

      // If interview completed, store overall results but DON'T auto-transition
      // Let the user see the last question's feedback first
      if (fb.interviewCompleted) {
        setInterviewResult({
          overallScore: fb.overallScore,
          overallFeedback: fb.overallFeedback,
        });
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Evaluation failed');
    } finally {
      setEvaluating(false);
    }
  };

  // Next question
  const handleNext = () => {
    setCurrentQ((prev) => prev + 1);
    setAnswer('');
    setFeedback(null);
    setTimer(0);
  };

  // Restart
  const handleRestart = () => {
    setPhase('setup');
    setInterview(null);
    setCurrentQ(0);
    setAnswer('');
    setFeedback(null);
    setAllFeedback([]);
    setInterviewResult(null);
    setTimer(0);
  };

  // ── SETUP PHASE ──
  if (phase === 'setup') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">AI Interview Simulator</h1>
          <p className="text-gray-500 mt-1">Practice with AI-generated questions and get instant feedback</p>
        </div>

        <div className="card">
          <h2 className="text-xl font-bold text-gray-900 mb-6">Configure Your Interview</h2>

          {/* Role Selection */}
          <div className="mb-6">
            <label className="block text-sm font-semibold text-gray-700 mb-3">Select Job Role</label>
            <div className="grid grid-cols-2 gap-3">
              {ROLES.map((r) => (
                <button
                  key={r}
                  onClick={() => setRole(r)}
                  className={`p-3 rounded-lg border-2 text-sm font-medium transition-all text-left ${
                    role === r
                      ? 'border-primary-500 bg-primary-50 text-primary-700'
                      : 'border-gray-200 hover:border-gray-300 text-gray-600'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {/* Level Selection */}
          <div className="mb-8">
            <label className="block text-sm font-semibold text-gray-700 mb-3">Experience Level</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {LEVELS.map((l) => (
                <button
                  key={l}
                  onClick={() => setLevel(l)}
                  className={`p-3 rounded-lg border-2 text-sm font-medium transition-all ${
                    level === l
                      ? 'border-green-500 bg-green-50 text-green-700'
                      : 'border-gray-200 hover:border-gray-300 text-gray-600'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <button onClick={handleStart} disabled={loading || !role || !level} className="btn-primary w-full text-lg py-3 flex items-center justify-center gap-2">
            {loading ? (
              <>
                <div className="spinner"></div>
                Generating Questions...
              </>
            ) : (
              <>
                <HiOutlinePlay className="w-5 h-5" />
                Start Interview
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // ── INTERVIEW PHASE ──
  if (phase === 'interview') {
    const question = interview.questions[currentQ];
    const isLastQuestion = currentQ === interview.questions.length - 1;
    const hasSpeechSupport = !!(window.SpeechRecognition || window.webkitSpeechRecognition);

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold text-gray-900">{interview.role}</h1>
            <p className="text-sm text-gray-500">{interview.experienceLevel}</p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-gray-500">
              <HiOutlineClock className="w-5 h-5" />
              <span className="font-mono text-lg">{formatTime(timer)}</span>
            </div>
            <span className="bg-primary-100 text-primary-700 font-semibold px-3 py-1 rounded-full text-sm">
              {currentQ + 1} / {interview.questions.length}
            </span>
          </div>
        </div>

        {/* Progress bar */}
        <div className="w-full h-2 bg-gray-200 rounded-full mb-8">
          <div
            className="h-2 bg-primary-500 rounded-full transition-all duration-500"
            style={{ width: `${((currentQ + (feedback ? 1 : 0)) / interview.questions.length) * 100}%` }}
          />
        </div>

        {/* Question Card */}
        <div className="card mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
              question.type === 'technical' ? 'bg-blue-100 text-blue-700' :
              question.type === 'behavioral' ? 'bg-purple-100 text-purple-700' :
              'bg-orange-100 text-orange-700'
            }`}>
              {question.type}
            </span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${
              question.difficulty === 'hard' ? 'bg-red-100 text-red-700' :
              question.difficulty === 'medium' ? 'bg-yellow-100 text-yellow-700' :
              'bg-green-100 text-green-700'
            }`}>
              {question.difficulty}
            </span>
          </div>
          <h2 className="text-lg font-semibold text-gray-900">{question.question}</h2>
        </div>

        {/* Answer Area */}
        {!feedback ? (
          <div className="card">
            <div className="flex items-center justify-between mb-2">
              <label className="block text-sm font-semibold text-gray-700">Your Answer</label>
              {hasSpeechSupport && (
                <button
                  onClick={toggleSpeechToText}
                  disabled={evaluating}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    isListening
                      ? 'bg-red-100 text-red-700 border border-red-300 animate-pulse'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200'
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
                      Voice Input
                    </>
                  )}
                </button>
              )}
            </div>
            {isListening && (
              <div className="mb-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-xs text-red-600 flex items-center gap-1.5">
                  <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></span>
                  Listening... Speak clearly into your microphone
                </p>
              </div>
            )}
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="Type your answer here... Be clear, structured, and specific."
              rows={6}
              className="input-field resize-none mb-4"
              disabled={evaluating}
            />
            <button
              onClick={handleSubmitAnswer}
              disabled={evaluating || !answer.trim()}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {evaluating ? (
                <>
                  <div className="spinner"></div>
                  AI is evaluating...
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
          // Feedback Card
          <div className="space-y-4 animate-slide-up">
            <div className="card border-primary-200">
              <h3 className="text-lg font-bold text-gray-900 mb-4">AI Evaluation</h3>

              <div className="flex flex-wrap justify-center gap-4 mb-6">
                <ScoreRing score={feedback.score * 10} label="Overall" size={90} />
                <ScoreRing score={feedback.evaluation.accuracy * 10} label="Accuracy" size={80} />
                <ScoreRing score={feedback.evaluation.clarity * 10} label="Clarity" size={80} />
                <ScoreRing score={feedback.evaluation.confidence * 10} label="Confidence" size={80} />
                <ScoreRing score={feedback.evaluation.completeness * 10} label="Complete" size={80} />
              </div>

              {/* Feedback text */}
              <div className="p-4 bg-gray-50 rounded-lg mb-4">
                <p className="text-sm text-gray-700">{feedback.feedback}</p>
              </div>

              {/* Improvement tips */}
              {feedback.improvementTips?.length > 0 && (
                <div className="mb-4">
                  <h4 className="text-sm font-semibold text-gray-700 mb-2 flex items-center gap-1">
                    <HiOutlineLightBulb className="w-4 h-4 text-yellow-500" />
                    Improvement Tips
                  </h4>
                  <ul className="space-y-1">
                    {feedback.improvementTips.map((tip, i) => (
                      <li key={i} className="text-sm text-gray-600 flex items-start gap-2">
                        <span className="text-primary-500 mt-1">•</span> {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Next / Complete button */}
              {!feedback.interviewCompleted ? (
                <button onClick={handleNext} className="btn-primary w-full flex items-center justify-center gap-2">
                  Next Question <HiOutlineChevronRight className="w-5 h-5" />
                </button>
              ) : (
                <button onClick={() => setPhase('results')} className="btn-success w-full flex items-center justify-center gap-2">
                  View Final Results <HiOutlineChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── RESULTS PHASE ──
  if (phase === 'results') {
    const overallScore = interviewResult?.overallScore || 0;
    const overallFeedback = interviewResult?.overallFeedback || '';

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-fade-in">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Interview Complete!</h1>
          <p className="text-gray-500">Here's how you performed</p>
        </div>

        {/* Overall Score */}
        <div className="card text-center mb-8">
          <ScoreRing score={overallScore} label="Overall Score" size={160} />
          {overallFeedback && (
            <p className="text-gray-600 mt-4 max-w-lg mx-auto">{overallFeedback}</p>
          )}
        </div>

        {/* Per-question breakdown */}
        <div className="space-y-4 mb-8">
          <h2 className="text-xl font-bold text-gray-900">Question-by-Question Breakdown</h2>
          {allFeedback.map((fb, i) => (
            <div key={i} className="card">
              <div className="flex items-start justify-between mb-3">
                <h3 className="text-sm font-semibold text-gray-900 flex-1 pr-4">
                  Q{i + 1}: {fb.question}
                </h3>
                <span className={`text-lg font-bold ${
                  fb.score >= 7 ? 'text-green-600' : fb.score >= 5 ? 'text-yellow-600' : 'text-red-600'
                }`}>
                  {fb.score}/10
                </span>
              </div>
              <p className="text-xs text-gray-400 mb-2">Your answer: "{fb.answer.substring(0, 100)}..."</p>
              <p className="text-sm text-gray-600">{fb.feedback}</p>
            </div>
          ))}
        </div>

        <div className="flex gap-4">
          <button onClick={handleRestart} className="btn-primary flex-1">
            Practice Again
          </button>
          <a href="/analytics" className="btn-secondary flex-1 text-center">
            View Analytics
          </a>
        </div>
      </div>
    );
  }
}
