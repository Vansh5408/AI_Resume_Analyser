const express = require('express');
const multer = require('multer');
const path = require('path');
const router = express.Router();
const { analyzeResume, getHistory, getAnalysis, deleteAnalysis, improveResume } = require('../controllers/resumeController');
const { protect } = require('../middleware/auth');

// Multer config for PDF uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, '..', 'uploads'));
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  if (file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new Error('Only PDF files are allowed'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB max
});

router.post('/analyze', protect, upload.single('resume'), analyzeResume);
router.post('/improve', protect, improveResume);
router.get('/history', protect, getHistory);
router.get('/:id', protect, getAnalysis);
router.delete('/:id', protect, deleteAnalysis);

module.exports = router;
