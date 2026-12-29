const express = require('express');
const multer = require('multer');
const router = express.Router();
const {
  analyzeResume,
  getHistory,
  getAnalysis,
  deleteAnalysis,
  improveResume,
  rescoreResume,
  generateCoverLetterHandler,
  exportAnalysis,
} = require('../controllers/resumeController');
const { protect } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimiters');
const { AppError } = require('../utils/constants');

// Memory storage avoids orphaned PII files on disk; controller verifies %PDF- magic bytes
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new AppError('Only PDF files are allowed', 400, 'INVALID_FILE_TYPE'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max
    files: 1,
    fields: 5,
    fieldSize: 64 * 1024, // 64KB max per text field (covers 15k-char JD)
  },
});

router.post('/analyze', protect, aiLimiter, upload.single('resume'), analyzeResume);
router.post('/improve', protect, aiLimiter, improveResume);
router.get('/history', protect, getHistory);
router.post('/:id/rescore', protect, rescoreResume);
router.post('/:id/cover-letter', protect, aiLimiter, generateCoverLetterHandler);
router.get('/:id/export', protect, exportAnalysis);
router.get('/:id', protect, getAnalysis);
router.delete('/:id', protect, deleteAnalysis);

module.exports = router;
