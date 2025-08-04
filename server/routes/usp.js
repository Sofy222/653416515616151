const express = require('express');
const { RateLimiterMemory } = require('rate-limiter-flexible');
const NLPAnalyzer = require('../services/nlpAnalyzer');
const USPGenerator = require('../services/uspGenerator');

const router = express.Router();
const nlpAnalyzer = new NLPAnalyzer();
const uspGenerator = new USPGenerator();

// Rate limiting
const rateLimiter = new RateLimiterMemory({
  keyGenerator: (req) => req.ip,
  points: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 50,
  duration: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 900000, // 15 minutes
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
 * POST /api/usp/generate
 * Generate USPs from text analysis
 */
router.post('/generate', rateLimitMiddleware, async (req, res) => {
  try {
    const { 
      text, 
      analysisResults,
      options = {} 
    } = req.body;

    let analysis;

    // If analysis results are provided, use them; otherwise analyze the text
    if (analysisResults) {
      analysis = analysisResults;
    } else if (text) {
      // Validate text input
      if (typeof text !== 'string' || text.length < 50) {
        return res.status(400).json({
          error: 'Invalid input',
          message: 'Text input must be a string with at least 50 characters'
        });
      }

      if (text.length > 50000) {
        return res.status(400).json({
          error: 'Text too long',
          message: 'Text input cannot exceed 50,000 characters'
        });
      }

      // Perform NLP analysis
      analysis = nlpAnalyzer.analyzeText(text);
    } else {
      return res.status(400).json({
        error: 'Missing input',
        message: 'Either text or analysisResults must be provided'
      });
    }

    // Validate analysis results
    if (!analysis.painPoints || !analysis.themes || !analysis.implicitNeeds) {
      return res.status(400).json({
        error: 'Invalid analysis',
        message: 'Analysis results are incomplete or invalid'
      });
    }

    // Set default options
    const generationOptions = {
      count: options.count || 6,
      includeShort: options.includeShort !== false,
      includeLong: options.includeLong !== false,
      businessType: options.businessType || 'general',
      targetAudience: options.targetAudience || 'small and medium businesses',
      ...options
    };

    // Generate USPs
    const startTime = Date.now();
    const usps = await uspGenerator.generateUSPs(analysis, generationOptions);
    const processingTime = Date.now() - startTime;

    // Prepare response
    const response = {
      usps: usps,
      analysis: {
        summary: analysis.summary,
        topThemes: analysis.themes.slice(0, 3),
        topPainPoints: analysis.painPoints.slice(0, 5),
        topImplicitNeeds: analysis.implicitNeeds.slice(0, 5)
      },
      metadata: {
        generationOptions,
        totalUSPs: usps.length,
        processingTime,
        timestamp: new Date().toISOString(),
        hasAIGeneration: !!process.env.OPENAI_API_KEY
      }
    };

    res.json(response);
  } catch (error) {
    console.error('USP generation error:', error);
    res.status(500).json({
      error: 'Generation failed',
      message: 'An error occurred while generating USPs'
    });
  }
});

/**
 * POST /api/usp/regenerate
 * Regenerate specific USPs or generate more variations
 */
router.post('/regenerate', rateLimitMiddleware, async (req, res) => {
  try {
    const { 
      analysisResults,
      excludeIds = [],
      options = {}
    } = req.body;

    if (!analysisResults) {
      return res.status(400).json({
        error: 'Missing analysis',
        message: 'Analysis results are required for regeneration'
      });
    }

    // Set options for regeneration (usually more creative)
    const regenerationOptions = {
      count: options.count || 3,
      includeShort: options.includeShort !== false,
      includeLong: options.includeLong !== false,
      businessType: options.businessType || 'general',
      targetAudience: options.targetAudience || 'small and medium businesses',
      temperature: 0.9, // Higher creativity for regeneration
      ...options
    };

    // Generate new USPs
    const startTime = Date.now();
    const allUSPs = await uspGenerator.generateUSPs(analysisResults, regenerationOptions);
    
    // Filter out excluded IDs
    const newUSPs = allUSPs.filter(usp => !excludeIds.includes(usp.id));
    const processingTime = Date.now() - startTime;

    const response = {
      usps: newUSPs.slice(0, regenerationOptions.count),
      metadata: {
        regenerationOptions,
        excludedCount: excludeIds.length,
        processingTime,
        timestamp: new Date().toISOString()
      }
    };

    res.json(response);
  } catch (error) {
    console.error('USP regeneration error:', error);
    res.status(500).json({
      error: 'Regeneration failed',
      message: 'An error occurred while regenerating USPs'
    });
  }
});

/**
 * POST /api/usp/analyze-and-generate
 * Combined endpoint: analyze text and generate USPs in one request
 */
router.post('/analyze-and-generate', rateLimitMiddleware, async (req, res) => {
  try {
    const { text, options = {} } = req.body;

    // Validate text input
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

    const startTime = Date.now();

    // Step 1: Analyze text
    const analysis = nlpAnalyzer.analyzeText(text);
    const analysisTime = Date.now() - startTime;

    // Step 2: Generate USPs
    const generationOptions = {
      count: options.count || 6,
      includeShort: options.includeShort !== false,
      includeLong: options.includeLong !== false,
      businessType: options.businessType || 'general',
      targetAudience: options.targetAudience || 'small and medium businesses',
      ...options
    };

    const usps = await uspGenerator.generateUSPs(analysis, generationOptions);
    const totalProcessingTime = Date.now() - startTime;

    // Prepare comprehensive response
    const response = {
      usps: usps,
      analysis: {
        painPoints: analysis.painPoints,
        themes: analysis.themes,
        implicitNeeds: analysis.implicitNeeds,
        keywords: analysis.keywords.slice(0, 10), // Top 10 keywords
        emotions: analysis.emotions,
        summary: analysis.summary
      },
      metadata: {
        textLength: text.length,
        wordCount: text.split(/\s+/).length,
        generationOptions,
        totalUSPs: usps.length,
        processingTime: {
          analysis: analysisTime,
          generation: totalProcessingTime - analysisTime,
          total: totalProcessingTime
        },
        timestamp: new Date().toISOString(),
        hasAIGeneration: !!process.env.OPENAI_API_KEY
      }
    };

    res.json(response);
  } catch (error) {
    console.error('Combined analysis and generation error:', error);
    res.status(500).json({
      error: 'Processing failed',
      message: 'An error occurred while analyzing text and generating USPs'
    });
  }
});

/**
 * GET /api/usp/templates
 * Get available USP templates and categories
 */
router.get('/templates', (req, res) => {
  try {
    const templates = {
      categories: [
        'Time & Efficiency',
        'Cost & Pricing', 
        'Quality & Performance',
        'User Experience',
        'Support & Service',
        'Features & Functionality'
      ],
      patterns: [
        {
          name: 'Direct Pain Relief',
          template: 'Stop {pain} - Start {solution}',
          type: 'short',
          examples: ['Stop Wasting Time - Start Getting Results']
        },
        {
          name: 'Benefit Focused',
          template: 'Finally, {benefit} That Actually Works',
          type: 'short', 
          examples: ['Finally, Customer Support That Actually Works']
        },
        {
          name: 'Time Promise',
          template: 'Get {result} in {timeframe}, Not {oldTimeframe}',
          type: 'short',
          examples: ['Get Results in Minutes, Not Hours']
        },
        {
          name: 'Problem Solution',
          template: 'Say Goodbye to {problem} and Hello to {solution}',
          type: 'long',
          examples: ['Say Goodbye to Slow Loading and Hello to Lightning-Fast Performance']
        },
        {
          name: 'Transformation',
          template: 'Transform Your {area} Experience in Just {timeframe}',
          type: 'long',
          examples: ['Transform Your Customer Service Experience in Just 24 Hours']
        }
      ],
      businessTypes: [
        'E-commerce',
        'SaaS/Software',
        'Consulting',
        'Healthcare',
        'Education',
        'Financial Services',
        'Manufacturing',
        'Real Estate',
        'General'
      ]
    };

    res.json(templates);
  } catch (error) {
    console.error('Templates fetch error:', error);
    res.status(500).json({
      error: 'Failed to fetch templates',
      message: 'An error occurred while fetching USP templates'
    });
  }
});

/**
 * POST /api/usp/rate
 * Rate a USP for effectiveness (future feature for learning)
 */
router.post('/rate', rateLimitMiddleware, async (req, res) => {
  try {
    const { uspId, rating, feedback } = req.body;

    if (!uspId || typeof rating !== 'number' || rating < 1 || rating > 5) {
      return res.status(400).json({
        error: 'Invalid input',
        message: 'USP ID and rating (1-5) are required'
      });
    }

    // TODO: Store rating in database for future ML improvements
    console.log(`USP Rating: ${uspId} - ${rating}/5`, feedback ? `Feedback: ${feedback}` : '');

    res.json({
      success: true,
      message: 'Rating recorded successfully',
      uspId,
      rating
    });
  } catch (error) {
    console.error('Rating error:', error);
    res.status(500).json({
      error: 'Rating failed',
      message: 'An error occurred while recording the rating'
    });
  }
});

module.exports = router;