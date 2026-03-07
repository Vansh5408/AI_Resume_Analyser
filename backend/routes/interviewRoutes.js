const express = require('express');
const router = express.Router();
const {
  startInterview,
  evaluateInterviewAnswer,
  getHistory,
  getInterview,
  getAnalytics,
  deleteInterview,
} = require('../controllers/interviewController');
const { protect } = require('../middleware/auth');

router.post('/start', protect, startInterview);
router.post('/evaluate', protect, evaluateInterviewAnswer);
router.get('/history', protect, getHistory);
router.get('/analytics/summary', protect, getAnalytics);
router.get('/:id', protect, getInterview);
router.delete('/:id', protect, deleteInterview);

module.exports = router;
