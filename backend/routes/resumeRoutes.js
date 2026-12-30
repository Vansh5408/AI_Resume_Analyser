const path = require('path');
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
const { aiLimiter, rescoreLimiter } = require('../middleware/rateLimiters');
const { rejectDangerousKeys } = require('../middleware/security');
const { AppError } = require('../utils/constants');

// Memory storage avoids orphaned PII files on disk; controller verifies %PDF- magic bytes
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const mime = typeof file.mimetype === 'string' ? file.mimetype.toLowerCase() : '';
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (mime === 'application/pdf' && ext === '.pdf') {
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
    parts: 6,
    fieldSize: 64 * 1024, // 64KB max per text field (covers 15k-char JD)
  },
});

const uploadSingleResume = (req, res, next) => {
  upload.single('resume')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof AppError || err.name === 'MulterError') {
      return next(err);
    }
    if (
      err instanceof Error &&
      /multipart|boundary|part header|unexpected end of form|terminated early|field name/i.test(
        err.message || ''
      )
    ) {
      return next(new AppError('Invalid multipart upload payload.', 400, 'INVALID_MULTIPART'));
    }
    return next(err);
  });
};

router.post('/analyze', protect, aiLimiter, uploadSingleResume, rejectDangerousKeys, analyzeResume);
router.post('/improve', protect, aiLimiter, improveResume);
router.get('/history', protect, getHistory);
router.post('/:id/rescore', protect, rescoreLimiter, rescoreResume);
router.post('/:id/cover-letter', protect, aiLimiter, generateCoverLetterHandler);
router.get('/:id/export', protect, exportAnalysis);
router.get('/:id', protect, getAnalysis);
router.delete('/:id', protect, deleteAnalysis);

module.exports = router;
