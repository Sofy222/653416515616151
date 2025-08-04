const express = require('express');
const { RateLimiterMemory } = require('rate-limiter-flexible');

const router = express.Router();

// Rate limiting for sharing actions
const shareLimiter = new RateLimiterMemory({
  keyGenerator: (req) => req.ip,
  points: 20, // 20 shares per window
  duration: 3600000, // 1 hour
});

// Rate limiting middleware
const rateLimitMiddleware = async (req, res, next) => {
  try {
    await shareLimiter.consume(req.ip);
    next();
  } catch (rejRes) {
    const secs = Math.round(rejRes.msBeforeNext / 1000) || 1;
    res.set('Retry-After', String(secs));
    res.status(429).json({
      error: 'Too many shares',
      message: `Share limit exceeded. Try again in ${secs} seconds.`
    });
  }
};

/**
 * POST /api/share/usp
 * Share a USP via Telegram or other platforms
 */
router.post('/usp', rateLimitMiddleware, async (req, res) => {
  try {
    const { 
      uspText, 
      uspId, 
      platform = 'telegram',
      shareType = 'direct',
      metadata = {}
    } = req.body;

    if (!uspText || !uspId) {
      return res.status(400).json({
        error: 'Missing data',
        message: 'USP text and ID are required'
      });
    }

    // Generate shareable content based on platform
    const shareContent = generateShareContent(uspText, platform, shareType, metadata);
    
    // Log sharing activity (for analytics)
    console.log(`USP Shared: ${uspId} via ${platform} (${shareType})`);

    // TODO: Track sharing metrics in database
    // await trackShare(uspId, platform, shareType, req.ip);

    res.json({
      success: true,
      shareContent,
      shareUrl: shareContent.url,
      message: 'USP prepared for sharing'
    });
  } catch (error) {
    console.error('Share USP error:', error);
    res.status(500).json({
      error: 'Sharing failed',
      message: 'An error occurred while preparing USP for sharing'
    });
  }
});

/**
 * POST /api/share/invite
 * Generate invitation link for colleagues/partners
 */
router.post('/invite', rateLimitMiddleware, async (req, res) => {
  try {
    const { 
      inviteType = 'colleague',
      message,
      platform = 'telegram'
    } = req.body;

    // Generate invitation content
    const inviteContent = generateInviteContent(inviteType, message, platform);
    
    // TODO: Generate unique referral tracking
    const referralCode = generateReferralCode();
    
    console.log(`Invitation generated: ${inviteType} via ${platform}`);

    res.json({
      success: true,
      inviteContent,
      referralCode,
      message: 'Invitation prepared successfully'
    });
  } catch (error) {
    console.error('Invite generation error:', error);
    res.status(500).json({
      error: 'Invitation failed',
      message: 'An error occurred while generating invitation'
    });
  }
});

/**
 * POST /api/share/success-story
 * Share success story (anonymized)
 */
router.post('/success-story', rateLimitMiddleware, async (req, res) => {
  try {
    const { 
      uspText,
      businessType,
      result,
      improvement,
      allowSharing = false
    } = req.body;

    if (!uspText || !result) {
      return res.status(400).json({
        error: 'Missing data',
        message: 'USP text and result are required'
      });
    }

    if (!allowSharing) {
      return res.status(400).json({
        error: 'Permission denied',
        message: 'User must consent to sharing success story'
      });
    }

    // Create anonymized success story
    const successStory = {
      id: generateStoryId(),
      businessType: businessType || 'Business',
      uspCategory: categorizeUSP(uspText),
      result: sanitizeResult(result),
      improvement: improvement || 'Significant improvement',
      timestamp: new Date().toISOString()
    };

    // TODO: Store in database for public display
    console.log('Success story submitted:', successStory);

    res.json({
      success: true,
      storyId: successStory.id,
      message: 'Success story submitted successfully'
    });
  } catch (error) {
    console.error('Success story error:', error);
    res.status(500).json({
      error: 'Submission failed',
      message: 'An error occurred while submitting success story'
    });
  }
});

/**
 * GET /api/share/success-stories
 * Get public success stories for inspiration
 */
router.get('/success-stories', async (req, res) => {
  try {
    const { limit = 10, businessType } = req.query;

    // TODO: Fetch from database
    // For now, return sample success stories
    const sampleStories = [
      {
        id: 'story_1',
        businessType: 'E-commerce',
        uspCategory: 'Time & Efficiency',
        result: 'Increased conversion rate by 35%',
        improvement: 'Customers responded to faster checkout promise',
        timestamp: '2024-01-15T10:30:00Z'
      },
      {
        id: 'story_2', 
        businessType: 'SaaS',
        uspCategory: 'User Experience',
        result: 'Reduced churn by 28%',
        improvement: 'Simplified onboarding message resonated',
        timestamp: '2024-01-14T15:45:00Z'
      },
      {
        id: 'story_3',
        businessType: 'Consulting',
        uspCategory: 'Cost & Pricing',
        result: 'Generated 50% more leads',
        improvement: 'Value-focused USP attracted price-conscious clients',
        timestamp: '2024-01-13T09:20:00Z'
      }
    ];

    let filteredStories = sampleStories;
    
    if (businessType) {
      filteredStories = sampleStories.filter(story => 
        story.businessType.toLowerCase() === businessType.toLowerCase()
      );
    }

    res.json({
      stories: filteredStories.slice(0, parseInt(limit)),
      total: filteredStories.length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('Success stories fetch error:', error);
    res.status(500).json({
      error: 'Fetch failed',
      message: 'An error occurred while fetching success stories'
    });
  }
});

/**
 * GET /api/share/stats
 * Get sharing statistics for viral mechanics
 */
router.get('/stats', async (req, res) => {
  try {
    // TODO: Fetch real stats from database
    const stats = {
      totalShares: 1247,
      totalUSPsGenerated: 8934,
      totalUsers: 567,
      topPlatform: 'telegram',
      avgSharesPerUSP: 2.3,
      successStoriesCount: 23,
      lastUpdated: new Date().toISOString()
    };

    res.json(stats);
  } catch (error) {
    console.error('Stats fetch error:', error);
    res.status(500).json({
      error: 'Stats unavailable',
      message: 'An error occurred while fetching statistics'
    });
  }
});

/**
 * Generate shareable content for different platforms
 */
function generateShareContent(uspText, platform, shareType, metadata) {
  const baseContent = {
    text: uspText,
    hashtags: ['#USP', '#Marketing', '#BusinessGrowth'],
    appUrl: process.env.CLIENT_URL || 'https://your-app-url.com'
  };

  switch (platform) {
    case 'telegram':
      return {
        ...baseContent,
        url: `https://t.me/share/url?url=${encodeURIComponent(baseContent.appUrl)}&text=${encodeURIComponent(`🚀 Check out this powerful USP I generated: "${uspText}" \n\nCreate your own at ${baseContent.appUrl}`)}`,
        formatted: `🚀 *Generated USP:*\n\n"${uspText}"\n\n💡 Create your own powerful USPs at ${baseContent.appUrl}`
      };
    
    case 'whatsapp':
      return {
        ...baseContent,
        url: `https://wa.me/?text=${encodeURIComponent(`🚀 Check out this powerful USP: "${uspText}" \n\nGenerate your own at ${baseContent.appUrl}`)}`,
        formatted: `🚀 Generated USP: "${uspText}"\n\n💡 Create yours at ${baseContent.appUrl}`
      };
    
    case 'twitter':
      const tweetText = `🚀 Just generated this powerful USP: "${uspText.length > 100 ? uspText.substring(0, 97) + '...' : uspText}" \n\n💡 Create yours at ${baseContent.appUrl} #USP #Marketing`;
      return {
        ...baseContent,
        url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`,
        formatted: tweetText
      };
    
    case 'linkedin':
      return {
        ...baseContent,
        url: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(baseContent.appUrl)}&title=${encodeURIComponent('Powerful USP Generated')}&summary=${encodeURIComponent(`"${uspText}" - Generated using AI-powered pain point analysis.`)}`,
        formatted: `🚀 Generated this powerful USP using AI analysis:\n\n"${uspText}"\n\n💡 Try it yourself: ${baseContent.appUrl}`
      };
    
    default:
      return {
        ...baseContent,
        url: baseContent.appUrl,
        formatted: `🚀 Generated USP: "${uspText}"\n\n💡 Create your own at ${baseContent.appUrl}`
      };
  }
}

/**
 * Generate invitation content for different platforms
 */
function generateInviteContent(inviteType, customMessage, platform) {
  const appUrl = process.env.CLIENT_URL || 'https://your-app-url.com';
  
  const inviteMessages = {
    colleague: `👋 Hi! I've been using this amazing USP generator that analyzes customer pain points and creates powerful unique selling propositions. \n\n🚀 It's helped me create much more effective marketing messages. \n\nCheck it out: ${appUrl}`,
    partner: `🤝 Hey! I found this incredible tool that generates USPs based on customer feedback analysis. \n\n💡 Perfect for our marketing efforts - it identifies real pain points and creates compelling propositions. \n\nTake a look: ${appUrl}`,
    friend: `Hey! 😊 Remember how we talked about improving marketing messages? \n\n🎯 I found this tool that analyzes customer complaints and generates powerful USPs automatically. \n\nThought you'd find it interesting: ${appUrl}`
  };

  const baseMessage = customMessage || inviteMessages[inviteType] || inviteMessages.colleague;

  switch (platform) {
    case 'telegram':
      return {
        text: baseMessage,
        url: `https://t.me/share/url?url=${encodeURIComponent(appUrl)}&text=${encodeURIComponent(baseMessage)}`,
        formatted: baseMessage
      };
    
    case 'whatsapp':
      return {
        text: baseMessage,
        url: `https://wa.me/?text=${encodeURIComponent(baseMessage)}`,
        formatted: baseMessage
      };
    
    case 'email':
      return {
        text: baseMessage,
        subject: 'Check out this USP Generator Tool!',
        body: baseMessage,
        url: `mailto:?subject=${encodeURIComponent('Check out this USP Generator Tool!')}&body=${encodeURIComponent(baseMessage)}`
      };
    
    default:
      return {
        text: baseMessage,
        url: appUrl,
        formatted: baseMessage
      };
  }
}

/**
 * Generate unique referral code
 */
function generateReferralCode() {
  return 'REF_' + Math.random().toString(36).substring(2, 8).toUpperCase() + '_' + Date.now().toString(36);
}

/**
 * Generate unique story ID
 */
function generateStoryId() {
  return 'story_' + Math.random().toString(36).substring(2, 10) + '_' + Date.now();
}

/**
 * Categorize USP for success stories
 */
function categorizeUSP(uspText) {
  const text = uspText.toLowerCase();
  
  if (text.includes('time') || text.includes('fast') || text.includes('quick') || text.includes('instant')) {
    return 'Time & Efficiency';
  }
  if (text.includes('cost') || text.includes('price') || text.includes('affordable') || text.includes('cheap')) {
    return 'Cost & Pricing';
  }
  if (text.includes('quality') || text.includes('reliable') || text.includes('performance')) {
    return 'Quality & Performance';
  }
  if (text.includes('easy') || text.includes('simple') || text.includes('user') || text.includes('experience')) {
    return 'User Experience';
  }
  if (text.includes('support') || text.includes('service') || text.includes('help')) {
    return 'Support & Service';
  }
  
  return 'General';
}

/**
 * Sanitize result text for public display
 */
function sanitizeResult(result) {
  // Remove any potentially sensitive information
  return result
    .replace(/\$\d+/g, 'significant amount') // Remove specific dollar amounts
    .replace(/\d+%/g, match => match) // Keep percentages
    .replace(/\b\d{4,}\b/g, 'significant number') // Remove large numbers that might be sensitive
    .trim();
}

module.exports = router;