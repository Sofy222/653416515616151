const OpenAI = require('openai');

class USPGenerator {
  constructor() {
    this.openai = process.env.OPENAI_API_KEY ? new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    }) : null;
  }

  /**
   * Generate USPs based on analyzed pain points and implicit needs
   * @param {Object} analysisResults - Results from NLP analysis
   * @param {Object} options - Generation options
   * @returns {Array} Array of generated USPs
   */
  async generateUSPs(analysisResults, options = {}) {
    const {
      painPoints,
      themes,
      implicitNeeds,
      keywords,
      emotions,
      summary
    } = analysisResults;

    const {
      count = 6,
      includeShort = true,
      includeLong = true,
      businessType = 'general',
      targetAudience = 'small and medium businesses'
    } = options;

    // Generate USPs using multiple approaches
    const usps = [];

    // 1. Rule-based USP generation (fallback if no OpenAI)
    const ruleBased = this.generateRuleBasedUSPs(painPoints, themes, implicitNeeds, keywords);
    usps.push(...ruleBased);

    // 2. AI-powered USP generation (if OpenAI is available)
    if (this.openai) {
      try {
        const aiGenerated = await this.generateAIUSPs(analysisResults, options);
        usps.push(...aiGenerated);
      } catch (error) {
        console.error('AI USP generation failed:', error);
        // Continue with rule-based generation
      }
    }

    // 3. Template-based USP generation
    const templateBased = this.generateTemplateUSPs(painPoints, themes, implicitNeeds);
    usps.push(...templateBased);

    // Filter, score, and rank USPs
    const processedUSPs = this.processAndRankUSPs(usps, analysisResults);

    // Return top USPs based on requested count
    return processedUSPs.slice(0, count);
  }

  /**
   * Generate rule-based USPs using predefined patterns
   * @param {Array} painPoints 
   * @param {Array} themes 
   * @param {Array} implicitNeeds 
   * @param {Array} keywords 
   * @returns {Array} Array of USPs
   */
  generateRuleBasedUSPs(painPoints, themes, implicitNeeds, keywords) {
    const usps = [];
    const topPains = painPoints.slice(0, 5);
    const topNeeds = implicitNeeds.slice(0, 5);
    const topThemes = themes.slice(0, 3);

    // Pattern 1: Direct pain relief
    topPains.forEach((pain, index) => {
      const category = pain.category;
      const solutions = this.getCategorySolutions(category);
      
      solutions.forEach(solution => {
        usps.push({
          text: `${solution} - No More ${this.extractPainKeyword(pain.text)}`,
          type: 'short',
          category: category,
          painScore: pain.painScore,
          approach: 'direct_relief',
          source: 'rule_based'
        });
      });
    });

    // Pattern 2: Benefit-focused
    topNeeds.forEach(need => {
      usps.push({
        text: `Finally, ${need.need} That Actually Works`,
        type: 'short',
        category: need.category,
        painScore: need.strength,
        approach: 'benefit_focused',
        source: 'rule_based'
      });
    });

    // Pattern 3: Time/efficiency focused
    if (themes.some(t => t.category === 'Time & Efficiency')) {
      usps.push({
        text: 'Get Results in Minutes, Not Hours',
        type: 'short',
        category: 'Time & Efficiency',
        painScore: 8,
        approach: 'time_focused',
        source: 'rule_based'
      });
    }

    // Pattern 4: Cost-focused
    if (themes.some(t => t.category === 'Cost & Pricing')) {
      usps.push({
        text: 'Premium Results Without Premium Prices',
        type: 'short',
        category: 'Cost & Pricing',
        painScore: 7,
        approach: 'cost_focused',
        source: 'rule_based'
      });
    }

    return usps;
  }

  /**
   * Generate AI-powered USPs using OpenAI
   * @param {Object} analysisResults 
   * @param {Object} options 
   * @returns {Array} Array of AI-generated USPs
   */
  async generateAIUSPs(analysisResults, options) {
    const { painPoints, themes, implicitNeeds, summary } = analysisResults;
    const { businessType, targetAudience } = options;

    const prompt = this.buildAIPrompt(painPoints, themes, implicitNeeds, summary, businessType, targetAudience);

    try {
      const response = await this.openai.chat.completions.create({
        model: "gpt-3.5-turbo",
        messages: [
          {
            role: "system",
            content: "You are an expert marketing copywriter specializing in creating compelling unique selling propositions (USPs) that directly address customer pain points. Generate USPs that are emotional, specific, and action-oriented."
          },
          {
            role: "user",
            content: prompt
          }
        ],
        max_tokens: 800,
        temperature: 0.8,
      });

      const generatedText = response.choices[0]?.message?.content || '';
      return this.parseAIResponse(generatedText, analysisResults);
    } catch (error) {
      console.error('OpenAI API error:', error);
      return [];
    }
  }

  /**
   * Build prompt for AI USP generation
   * @param {Array} painPoints 
   * @param {Array} themes 
   * @param {Array} implicitNeeds 
   * @param {Object} summary 
   * @param {string} businessType 
   * @param {string} targetAudience 
   * @returns {string} AI prompt
   */
  buildAIPrompt(painPoints, themes, implicitNeeds, summary, businessType, targetAudience) {
    const topPains = painPoints.slice(0, 5).map(p => p.text).join('\n- ');
    const topThemes = themes.slice(0, 3).map(t => t.category).join(', ');
    const topNeeds = implicitNeeds.slice(0, 5).map(n => n.need).join('\n- ');

    return `
Based on the following customer pain analysis, create 8 compelling USPs (Unique Selling Propositions):

TARGET AUDIENCE: ${targetAudience}
BUSINESS TYPE: ${businessType}
EMOTIONAL TONE: ${summary.emotionalTone}
URGENCY LEVEL: ${summary.urgencyLevel}

TOP CUSTOMER PAIN POINTS:
- ${topPains}

MAIN THEMES: ${topThemes}

IMPLICIT CUSTOMER NEEDS:
- ${topNeeds}

Please generate 8 USPs in the following format:
- 4 short USPs (5-8 words, perfect for headlines)
- 4 longer USPs (15-25 words, perfect for descriptions)

Requirements:
1. Address the specific pain points mentioned
2. Use emotional language that resonates with the target audience
3. Be specific and avoid generic claims
4. Include power words and action-oriented language
5. Make each USP unique and compelling

Format your response as:
SHORT USPS:
1. [USP text]
2. [USP text]
3. [USP text]
4. [USP text]

LONG USPS:
1. [USP text]
2. [USP text]
3. [USP text]
4. [USP text]
`;
  }

  /**
   * Parse AI response and convert to USP objects
   * @param {string} response 
   * @param {Object} analysisResults 
   * @returns {Array} Array of USP objects
   */
  parseAIResponse(response, analysisResults) {
    const usps = [];
    const lines = response.split('\n').filter(line => line.trim());
    
    let currentType = null;
    
    lines.forEach(line => {
      const trimmed = line.trim();
      
      if (trimmed.includes('SHORT USP')) {
        currentType = 'short';
        return;
      }
      
      if (trimmed.includes('LONG USP')) {
        currentType = 'long';
        return;
      }
      
      // Extract USP text (remove numbering)
      const uspMatch = trimmed.match(/^\d+\.\s*(.+)$/);
      if (uspMatch && currentType) {
        const uspText = uspMatch[1].trim();
        
        usps.push({
          text: uspText,
          type: currentType,
          painScore: this.calculateUSPRelevance(uspText, analysisResults),
          approach: 'ai_generated',
          source: 'openai',
          category: this.categorizeUSP(uspText, analysisResults.themes)
        });
      }
    });
    
    return usps;
  }

  /**
   * Generate template-based USPs
   * @param {Array} painPoints 
   * @param {Array} themes 
   * @param {Array} implicitNeeds 
   * @returns {Array} Array of template-based USPs
   */
  generateTemplateUSPs(painPoints, themes, implicitNeeds) {
    const usps = [];
    const templates = this.getUSPTemplates();
    
    // Use top pain points and needs to fill templates
    const topPain = painPoints[0];
    const topNeed = implicitNeeds[0];
    const primaryTheme = themes[0];
    
    if (topPain && topNeed && primaryTheme) {
      const painKeyword = this.extractPainKeyword(topPain.text);
      const needPhrase = topNeed.need.toLowerCase();
      
      templates.forEach(template => {
        const filledUSP = template.text
          .replace('{pain}', painKeyword)
          .replace('{need}', needPhrase)
          .replace('{category}', primaryTheme.category.toLowerCase());
        
        usps.push({
          text: filledUSP,
          type: template.type,
          category: primaryTheme.category,
          painScore: topPain.painScore * 0.8, // Slightly lower score for templates
          approach: 'template_based',
          source: 'template'
        });
      });
    }
    
    return usps;
  }

  /**
   * Get USP templates
   * @returns {Array} Array of USP templates
   */
  getUSPTemplates() {
    return [
      { text: "Stop Struggling With {pain} - Start Succeeding Today", type: "short" },
      { text: "The Only Solution You Need for {need}", type: "short" },
      { text: "Transform Your {category} Experience in Just Minutes", type: "short" },
      { text: "Finally, {need} Without the Headaches and Frustration", type: "long" },
      { text: "Say Goodbye to {pain} and Hello to Effortless Results", type: "long" },
      { text: "The Smart Way to {need} - No More Wasted Time or Money", type: "long" }
    ];
  }

  /**
   * Get solutions for different pain categories
   * @param {string} category 
   * @returns {Array} Array of solutions
   */
  getCategorySolutions(category) {
    const solutions = {
      'Time & Efficiency': [
        'Lightning-Fast Results',
        'Instant Solutions',
        'Automated Excellence',
        'Streamlined Success'
      ],
      'Cost & Pricing': [
        'Affordable Excellence',
        'Maximum Value',
        'Budget-Friendly Results',
        'Premium Quality, Fair Price'
      ],
      'Quality & Performance': [
        'Guaranteed Results',
        'Proven Performance',
        'Reliable Solutions',
        'Professional-Grade Quality'
      ],
      'User Experience': [
        'Effortless Experience',
        'Intuitive Solutions',
        'User-Friendly Excellence',
        'Simplified Success'
      ],
      'Support & Service': [
        'Expert Support',
        '24/7 Assistance',
        'Dedicated Help',
        'Personal Guidance'
      ],
      'Features & Functionality': [
        'Complete Solution',
        'All-in-One Platform',
        'Comprehensive Tools',
        'Advanced Features'
      ]
    };

    return solutions[category] || ['Complete Solution', 'Better Results', 'Improved Experience'];
  }

  /**
   * Extract key pain keyword from pain point text
   * @param {string} painText 
   * @returns {string} Pain keyword
   */
  extractPainKeyword(painText) {
    const painWords = [
      'slow', 'expensive', 'difficult', 'complicated', 'frustrating',
      'confusing', 'unreliable', 'poor', 'bad', 'terrible', 'awful',
      'waste', 'problem', 'issue', 'trouble', 'challenge'
    ];

    const words = painText.toLowerCase().split(/\s+/);
    const foundPain = words.find(word => painWords.some(pain => word.includes(pain)));
    
    return foundPain || 'problems';
  }

  /**
   * Calculate USP relevance score based on analysis results
   * @param {string} uspText 
   * @param {Object} analysisResults 
   * @returns {number} Relevance score
   */
  calculateUSPRelevance(uspText, analysisResults) {
    const { keywords, themes, painPoints } = analysisResults;
    let score = 5; // Base score
    
    // Check keyword overlap
    const uspWords = uspText.toLowerCase().split(/\s+/);
    const keywordMatches = keywords.filter(k => 
      uspWords.some(word => word.includes(k.word.toLowerCase()))
    );
    score += keywordMatches.length * 0.5;
    
    // Check theme relevance
    const themeKeywords = themes.flatMap(t => t.category.toLowerCase().split(/\s+/));
    const themeMatches = uspWords.filter(word => 
      themeKeywords.some(theme => word.includes(theme))
    );
    score += themeMatches.length;
    
    // Check pain point relevance
    const painKeywords = painPoints.flatMap(p => p.patterns.map(pattern => pattern.toLowerCase()));
    const painMatches = uspWords.filter(word => 
      painKeywords.some(pain => word.includes(pain))
    );
    score += painMatches.length * 1.5;
    
    return Math.min(score, 10); // Cap at 10
  }

  /**
   * Categorize USP based on themes
   * @param {string} uspText 
   * @param {Array} themes 
   * @returns {string} Category
   */
  categorizeUSP(uspText, themes) {
    const text = uspText.toLowerCase();
    
    for (const theme of themes) {
      const categoryWords = theme.category.toLowerCase().split(/\s+/);
      if (categoryWords.some(word => text.includes(word))) {
        return theme.category;
      }
    }
    
    return themes[0]?.category || 'General';
  }

  /**
   * Process and rank USPs
   * @param {Array} usps 
   * @param {Object} analysisResults 
   * @returns {Array} Processed and ranked USPs
   */
  processAndRankUSPs(usps, analysisResults) {
    // Remove duplicates
    const uniqueUSPs = this.removeDuplicateUSPs(usps);
    
    // Calculate final scores
    const scoredUSPs = uniqueUSPs.map(usp => ({
      ...usp,
      finalScore: this.calculateFinalUSPScore(usp, analysisResults),
      id: this.generateUSPId(usp.text)
    }));
    
    // Sort by final score
    return scoredUSPs.sort((a, b) => b.finalScore - a.finalScore);
  }

  /**
   * Remove duplicate USPs
   * @param {Array} usps 
   * @returns {Array} Unique USPs
   */
  removeDuplicateUSPs(usps) {
    const seen = new Set();
    return usps.filter(usp => {
      const normalized = usp.text.toLowerCase().replace(/[^\w\s]/g, '').trim();
      if (seen.has(normalized)) {
        return false;
      }
      seen.add(normalized);
      return true;
    });
  }

  /**
   * Calculate final USP score
   * @param {Object} usp 
   * @param {Object} analysisResults 
   * @returns {number} Final score
   */
  calculateFinalUSPScore(usp, analysisResults) {
    let score = usp.painScore || 5;
    
    // Bonus for AI-generated USPs
    if (usp.source === 'openai') {
      score += 2;
    }
    
    // Bonus for addressing high-urgency themes
    if (analysisResults.summary.urgencyLevel === 'Critical') {
      score += 1;
    }
    
    // Penalty for very long USPs in short category
    if (usp.type === 'short' && usp.text.split(' ').length > 8) {
      score -= 1;
    }
    
    // Bonus for emotional words
    const emotionalWords = ['stop', 'finally', 'never', 'instantly', 'guaranteed', 'transform'];
    const hasEmotionalWords = emotionalWords.some(word => 
      usp.text.toLowerCase().includes(word)
    );
    if (hasEmotionalWords) {
      score += 0.5;
    }
    
    return Math.max(score, 1); // Minimum score of 1
  }

  /**
   * Generate unique ID for USP
   * @param {string} text 
   * @returns {string} USP ID
   */
  generateUSPId(text) {
    return text.toLowerCase()
      .replace(/[^\w\s]/g, '')
      .replace(/\s+/g, '_')
      .substring(0, 50) + '_' + Date.now();
  }
}

module.exports = USPGenerator;