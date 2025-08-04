const natural = require('natural');
const compromise = require('compromise');
const Sentiment = require('sentiment');
const keyword = require('keyword-extractor');
const { removeStopwords } = require('stopword');

class NLPAnalyzer {
  constructor() {
    this.sentiment = new Sentiment();
    this.stemmer = natural.PorterStemmer;
    this.tokenizer = new natural.WordTokenizer();
  }

  /**
   * Main analysis function that processes text and extracts pain points
   * @param {string} text - Input text to analyze
   * @returns {Object} Analysis results
   */
  analyzeText(text) {
    if (!text || typeof text !== 'string') {
      throw new Error('Invalid text input');
    }

    const sentences = this.splitIntoSentences(text);
    const painPoints = this.extractPainPoints(sentences);
    const emotions = this.analyzeSentiment(sentences);
    const keywords = this.extractKeywords(text);
    const themes = this.identifyThemes(painPoints);
    const implicitNeeds = this.extractImplicitNeeds(painPoints, emotions);

    return {
      painPoints,
      emotions,
      keywords,
      themes,
      implicitNeeds,
      summary: this.generateSummary(painPoints, themes, emotions)
    };
  }

  /**
   * Split text into sentences for analysis
   * @param {string} text 
   * @returns {Array} Array of sentences
   */
  splitIntoSentences(text) {
    return compromise(text).sentences().out('array')
      .filter(sentence => sentence.length > 10) // Filter out very short sentences
      .map(sentence => sentence.trim());
  }

  /**
   * Extract pain points from sentences using pattern matching and sentiment
   * @param {Array} sentences 
   * @returns {Array} Array of pain point objects
   */
  extractPainPoints(sentences) {
    const painIndicators = [
      // Problem indicators
      /\b(problem|issue|trouble|difficulty|challenge|struggle|pain|frustrat|annoying|irritat)\w*/gi,
      // Negative experiences
      /\b(hate|dislike|awful|terrible|horrible|worst|bad|poor|disappointing)\w*/gi,
      // Complaint patterns
      /\b(complain|complaint|dissatisfied|unhappy|upset|angry|mad)\w*/gi,
      // Need/want patterns with negative context
      /\b(need|want|wish|hope|require|must have).*\b(but|however|unfortunately|sadly)\w*/gi,
      // Time/effort complaints
      /\b(takes? too long|waste of time|time-consuming|inefficient|slow)\w*/gi,
      // Cost/price complaints
      /\b(expensive|costly|overpriced|too much|can't afford)\w*/gi
    ];

    const painPoints = [];

    sentences.forEach((sentence, index) => {
      const sentimentScore = this.sentiment.analyze(sentence);
      const hasNegativeSentiment = sentimentScore.score < -1;
      
      let painScore = 0;
      let matchedPatterns = [];

      // Check for pain indicator patterns
      painIndicators.forEach((pattern, patternIndex) => {
        const matches = sentence.match(pattern);
        if (matches) {
          painScore += matches.length * (patternIndex + 1);
          matchedPatterns.push(...matches);
        }
      });

      // Additional scoring based on sentiment
      if (hasNegativeSentiment) {
        painScore += Math.abs(sentimentScore.score);
      }

      // If sentence has pain indicators or strong negative sentiment
      if (painScore > 0 || hasNegativeSentiment) {
        painPoints.push({
          text: sentence,
          painScore: painScore + Math.abs(sentimentScore.score),
          sentiment: sentimentScore,
          patterns: matchedPatterns,
          index: index,
          category: this.categorizePain(sentence, matchedPatterns)
        });
      }
    });

    // Sort by pain score (highest first)
    return painPoints.sort((a, b) => b.painScore - a.painScore);
  }

  /**
   * Categorize pain points into different types
   * @param {string} sentence 
   * @param {Array} patterns 
   * @returns {string} Category name
   */
  categorizePain(sentence, patterns) {
    const categories = {
      'Time & Efficiency': /\b(time|slow|fast|quick|efficient|delay|wait)\w*/gi,
      'Cost & Pricing': /\b(cost|price|expensive|cheap|money|budget|afford)\w*/gi,
      'Quality & Performance': /\b(quality|performance|work|function|reliable|stable)\w*/gi,
      'User Experience': /\b(easy|difficult|hard|simple|complex|confusing|intuitive)\w*/gi,
      'Support & Service': /\b(support|service|help|customer|staff|team)\w*/gi,
      'Features & Functionality': /\b(feature|function|capability|option|setting)\w*/gi
    };

    for (const [category, pattern] of Object.entries(categories)) {
      if (sentence.match(pattern)) {
        return category;
      }
    }

    return 'General';
  }

  /**
   * Analyze sentiment of sentences
   * @param {Array} sentences 
   * @returns {Object} Emotion analysis
   */
  analyzeSentiment(sentences) {
    const sentiments = sentences.map(sentence => this.sentiment.analyze(sentence));
    
    const totalScore = sentiments.reduce((sum, s) => sum + s.score, 0);
    const avgScore = totalScore / sentiments.length;
    
    const emotions = {
      overall: avgScore > 0 ? 'positive' : avgScore < -1 ? 'negative' : 'neutral',
      score: avgScore,
      distribution: {
        positive: sentiments.filter(s => s.score > 0).length,
        negative: sentiments.filter(s => s.score < -1).length,
        neutral: sentiments.filter(s => s.score >= -1 && s.score <= 0).length
      },
      strongNegative: sentiments.filter(s => s.score < -3).length
    };

    return emotions;
  }

  /**
   * Extract keywords from text
   * @param {string} text 
   * @returns {Array} Array of keywords
   */
  extractKeywords(text) {
    const extractionResult = keyword.extract(text, {
      language: 'english',
      remove_digits: true,
      return_changed_case: true,
      remove_duplicates: true
    });

    // Filter and score keywords
    const scoredKeywords = extractionResult
      .filter(word => word.length > 2)
      .map(word => ({
        word: word,
        frequency: (text.toLowerCase().match(new RegExp(word.toLowerCase(), 'g')) || []).length,
        relevance: this.calculateKeywordRelevance(word, text)
      }))
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 20); // Top 20 keywords

    return scoredKeywords;
  }

  /**
   * Calculate keyword relevance score
   * @param {string} keyword 
   * @param {string} text 
   * @returns {number} Relevance score
   */
  calculateKeywordRelevance(keyword, text) {
    const frequency = (text.toLowerCase().match(new RegExp(keyword.toLowerCase(), 'g')) || []).length;
    const textLength = text.split(' ').length;
    const tf = frequency / textLength;
    
    // Simple relevance calculation
    return tf * keyword.length * (keyword.length > 4 ? 1.5 : 1);
  }

  /**
   * Identify common themes from pain points
   * @param {Array} painPoints 
   * @returns {Array} Array of themes
   */
  identifyThemes(painPoints) {
    const themeGroups = {};
    
    painPoints.forEach(pain => {
      const category = pain.category;
      if (!themeGroups[category]) {
        themeGroups[category] = {
          category: category,
          count: 0,
          totalPainScore: 0,
          examples: []
        };
      }
      
      themeGroups[category].count++;
      themeGroups[category].totalPainScore += pain.painScore;
      themeGroups[category].examples.push(pain.text);
    });

    // Convert to array and sort by importance
    return Object.values(themeGroups)
      .map(theme => ({
        ...theme,
        avgPainScore: theme.totalPainScore / theme.count,
        examples: theme.examples.slice(0, 3) // Keep top 3 examples
      }))
      .sort((a, b) => b.avgPainScore - a.avgPainScore);
  }

  /**
   * Extract implicit needs from pain points
   * @param {Array} painPoints 
   * @param {Object} emotions 
   * @returns {Array} Array of implicit needs
   */
  extractImplicitNeeds(painPoints, emotions) {
    const implicitNeeds = [];
    
    // Mapping pain categories to implicit needs
    const needsMapping = {
      'Time & Efficiency': [
        'Save time and effort',
        'Streamline processes',
        'Automate repetitive tasks',
        'Get faster results'
      ],
      'Cost & Pricing': [
        'Better value for money',
        'Transparent pricing',
        'Affordable solutions',
        'Cost-effective options'
      ],
      'Quality & Performance': [
        'Reliable and consistent results',
        'High-quality outcomes',
        'Better performance',
        'Dependable solutions'
      ],
      'User Experience': [
        'Intuitive and easy-to-use interface',
        'Simplified processes',
        'Clear instructions',
        'User-friendly design'
      ],
      'Support & Service': [
        'Responsive customer support',
        'Expert guidance',
        'Quick problem resolution',
        'Personalized assistance'
      ],
      'Features & Functionality': [
        'Comprehensive features',
        'Customizable options',
        'Advanced capabilities',
        'Flexible solutions'
      ]
    };

    // Extract needs based on identified themes
    painPoints.forEach(pain => {
      const categoryNeeds = needsMapping[pain.category] || ['Better solutions', 'Improved experience'];
      categoryNeeds.forEach(need => {
        const existingNeed = implicitNeeds.find(n => n.need === need);
        if (existingNeed) {
          existingNeed.strength += pain.painScore;
          existingNeed.mentions++;
        } else {
          implicitNeeds.push({
            need: need,
            strength: pain.painScore,
            mentions: 1,
            category: pain.category
          });
        }
      });
    });

    return implicitNeeds
      .sort((a, b) => b.strength - a.strength)
      .slice(0, 10); // Top 10 implicit needs
  }

  /**
   * Generate analysis summary
   * @param {Array} painPoints 
   * @param {Array} themes 
   * @param {Object} emotions 
   * @returns {Object} Summary object
   */
  generateSummary(painPoints, themes, emotions) {
    return {
      totalPainPoints: painPoints.length,
      avgPainScore: painPoints.reduce((sum, p) => sum + p.painScore, 0) / painPoints.length,
      topThemes: themes.slice(0, 3).map(t => t.category),
      emotionalTone: emotions.overall,
      urgencyLevel: this.calculateUrgencyLevel(painPoints, emotions),
      keyInsights: this.generateKeyInsights(painPoints, themes, emotions)
    };
  }

  /**
   * Calculate urgency level based on pain scores and sentiment
   * @param {Array} painPoints 
   * @param {Object} emotions 
   * @returns {string} Urgency level
   */
  calculateUrgencyLevel(painPoints, emotions) {
    const avgPainScore = painPoints.reduce((sum, p) => sum + p.painScore, 0) / painPoints.length;
    const negativeRatio = emotions.distribution.negative / (emotions.distribution.positive + emotions.distribution.negative + emotions.distribution.neutral);
    
    if (avgPainScore > 8 && negativeRatio > 0.6) return 'Critical';
    if (avgPainScore > 5 && negativeRatio > 0.4) return 'High';
    if (avgPainScore > 3 && negativeRatio > 0.2) return 'Medium';
    return 'Low';
  }

  /**
   * Generate key insights from analysis
   * @param {Array} painPoints 
   * @param {Array} themes 
   * @param {Object} emotions 
   * @returns {Array} Array of insights
   */
  generateKeyInsights(painPoints, themes, emotions) {
    const insights = [];
    
    // Theme-based insights
    if (themes.length > 0) {
      insights.push(`Primary concern area: ${themes[0].category} (${themes[0].count} mentions)`);
    }
    
    // Emotional insights
    if (emotions.strongNegative > 0) {
      insights.push(`${emotions.strongNegative} instances of strong negative sentiment detected`);
    }
    
    // Pain intensity insights
    const highPainPoints = painPoints.filter(p => p.painScore > 7);
    if (highPainPoints.length > 0) {
      insights.push(`${highPainPoints.length} high-intensity pain points identified`);
    }
    
    return insights;
  }
}

module.exports = NLPAnalyzer;