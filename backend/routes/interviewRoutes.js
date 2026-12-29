const express = require('express');
const router = express.Router();
const {
  startInterview,
  evaluateInterviewAnswer,
  finishInterview,
  getHistory,
  getInterview,
  getAnalytics,
  deleteInterview,
} = require('../controllers/interviewController');
const { protect } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimiters');

router.post('/start', protect, aiLimiter, startInterview);
router.post('/evaluate', protect, aiLimiter, evaluateInterviewAnswer);
router.get('/history', protect, getHistory);
router.get('/analytics/summary', protect, getAnalytics);
router.post('/:id/finish', protect, finishInterview);
router.get('/:id', protect, getInterview);
router.delete('/:id', protect, deleteInterview);

module.exports = router;
