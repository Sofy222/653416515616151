const express = require('express');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const { RateLimiterMemory } = require('rate-limiter-flexible');
const NLPAnalyzer = require('../services/nlpAnalyzer');

const router = express.Router();
const nlpAnalyzer = new NLPAnalyzer();

// Rate limiting
const rateLimiter = new RateLimiterMemory({
  keyGenerator: (req) => req.ip,
  points: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100,
  duration: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 900000, // 15 minutes
});

// Multer configuration for file uploads
const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = (process.env.ALLOWED_FILE_TYPES || 'txt,csv').split(',');
    const fileExtension = file.originalname.split('.').pop().toLowerCase();
    
    if (allowedTypes.includes(fileExtension)) {
      cb(null, true);
    } else {
      cb(new Error(`File type .${fileExtension} not allowed. Allowed types: ${allowedTypes.join(', ')}`));
    }
  }
});

// Rate limiting middleware
const rateLimitMiddleware = async (req, res, next) => {
  try {
    await rateLimiter.consume(req.ip);
    next();
  } catch (rejRes) {
    const secs = Math.round(rejRes.msBeforeNext / 1000) || 1;
    res.set('Retry-After', String(secs));
    res.status(429).json({
      error: 'Too many requests',
      message: `Rate limit exceeded. Try again in ${secs} seconds.`
    });
  }
};

/**
 * POST /api/nlp/analyze-text
 * Analyze text input for pain points and sentiment
 */
router.post('/analyze-text', rateLimitMiddleware, async (req, res) => {
  try {
    const { text, options = {} } = req.body;

    // Validation
    if (!text || typeof text !== 'string') {
      return res.status(400).json({
        error: 'Invalid input',
        message: 'Text input is required and must be a string'
      });
    }

    if (text.length < 50) {
      return res.status(400).json({
        error: 'Text too short',
        message: 'Please provide at least 50 characters of text for meaningful analysis'
      });
    }

    if (text.length > 50000) {
      return res.status(400).json({
        error: 'Text too long',
        message: 'Text input cannot exceed 50,000 characters'
      });
    }

    // Perform NLP analysis
    const analysisResults = nlpAnalyzer.analyzeText(text);

    // Add metadata
    const response = {
      ...analysisResults,
      metadata: {
        textLength: text.length,
        wordCount: text.split(/\s+/).length,
        analysisTimestamp: new Date().toISOString(),
        processingTime: Date.now() - req.startTime
      }
    };

    res.json(response);
  } catch (error) {
    console.error('NLP analysis error:', error);
    res.status(500).json({
      error: 'Analysis failed',
      message: 'An error occurred while analyzing the text'
    });
  }
});

/**
 * POST /api/nlp/analyze-file
 * Analyze uploaded file for pain points and sentiment
 */
router.post('/analyze-file', rateLimitMiddleware, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'No file uploaded',
        message: 'Please upload a text or CSV file'
      });
    }

    const filePath = req.file.path;
    const fileExtension = req.file.originalname.split('.').pop().toLowerCase();
    let text = '';

    try {
      if (fileExtension === 'txt') {
        text = fs.readFileSync(filePath, 'utf8');
      } else if (fileExtension === 'csv') {
        text = await parseCSVFile(filePath);
      }

      // Clean up uploaded file
      fs.unlinkSync(filePath);
    } catch (fileError) {
      // Clean up file on error
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
      throw new Error('Failed to read uploaded file');
    }

    // Validation
    if (!text || text.length < 50) {
      return res.status(400).json({
        error: 'Insufficient content',
        message: 'The uploaded file must contain at least 50 characters of text'
      });
    }

    if (text.length > 100000) {
      return res.status(400).json({
        error: 'File too large',
        message: 'File content cannot exceed 100,000 characters'
      });
    }

    // Perform NLP analysis
    const analysisResults = nlpAnalyzer.analyzeText(text);

    // Add metadata
    const response = {
      ...analysisResults,
      metadata: {
        fileName: req.file.originalname,
        fileSize: req.file.size,
        fileType: fileExtension,
        textLength: text.length,
        wordCount: text.split(/\s+/).length,
        analysisTimestamp: new Date().toISOString(),
        processingTime: Date.now() - req.startTime
      }
    };

    res.json(response);
  } catch (error) {
    console.error('File analysis error:', error);
    
    // Clean up file if it still exists
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    res.status(500).json({
      error: 'File analysis failed',
      message: error.message || 'An error occurred while analyzing the uploaded file'
    });
  }
});

/**
 * GET /api/nlp/sample-data
 * Get sample data for testing the application
 */
router.get('/sample-data', (req, res) => {
  const sampleData = {
    ecommerce: {
      title: "E-commerce Customer Reviews",
      text: `The checkout process is so slow and frustrating. It takes forever to load each page and I often give up halfway through. The shipping costs are way too expensive and there's no transparency about additional fees until the very end. Customer support is terrible - they take days to respond and when they do, they don't actually solve the problem. The website is confusing to navigate and I can never find what I'm looking for. The product descriptions are misleading and the quality is much worse than expected. Returns are a nightmare - complicated process and they charge you for return shipping. The mobile app crashes constantly and is basically unusable. Prices keep changing without notice and there are never any good deals or discounts for loyal customers.`
    },
    saas: {
      title: "SaaS User Feedback",
      text: `The software is incredibly slow and crashes frequently, especially during important presentations. The user interface is outdated and confusing - it takes forever to figure out how to do basic tasks. Customer support is non-existent - tickets go unanswered for weeks. The pricing is too expensive for what you get and there are hidden fees everywhere. Integration with other tools we use is broken and causes constant sync issues. The mobile version is terrible and missing most features. Training materials are outdated and unhelpful. The reporting features are limited and don't give us the insights we need. Frequent updates break existing functionality and there's no warning. The onboarding process is overwhelming and takes too long.`
    },
    consulting: {
      title: "Professional Services Feedback",
      text: `Communication is poor - consultants don't respond to emails promptly and meetings are constantly rescheduled. The project timeline is always delayed and there's no clear explanation why. The cost keeps increasing with unexpected charges and scope creep. The quality of work is inconsistent and doesn't meet our standards. They don't understand our industry or specific needs. Reports and deliverables are generic and not tailored to our situation. The team assigned to our project keeps changing and we have to explain everything repeatedly. They use outdated methods and don't bring innovative solutions. Follow-up support is lacking once the project is complete. The whole process is disorganized and unprofessional.`
    }
  };

  res.json(sampleData);
});

/**
 * Helper function to parse CSV file and extract text content
 * @param {string} filePath - Path to CSV file
 * @returns {Promise<string>} - Extracted text content
 */
function parseCSVFile(filePath) {
  return new Promise((resolve, reject) => {
    const textContent = [];
    
    fs.createReadStream(filePath)
      .pipe(csv())
      .on('data', (row) => {
        // Extract text from all columns and join
        const rowText = Object.values(row).join(' ').trim();
        if (rowText) {
          textContent.push(rowText);
        }
      })
      .on('end', () => {
        const combinedText = textContent.join('\n');
        resolve(combinedText);
      })
      .on('error', (error) => {
        reject(error);
      });
  });
}

// Add timestamp to request for processing time calculation
router.use((req, res, next) => {
  req.startTime = Date.now();
  next();
});

module.exports = router;