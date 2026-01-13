const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');

module.exports = function(db) {
  const LiveKitHelpers = require('../../lib/livekit-helpers');
  const helpers = new LiveKitHelpers(db);
  
  /**
   * POST /api/livekit/token
   * Generate JWT token for LiveKit dashboard access
   * Requires: { userId, projectId }
   */
  router.post('/token', async (req, res) => {
    try {
      const { userId, projectId } = req.body;
      
      // 1. Validate required fields
      if (!userId || !projectId) {
        return res.status(400).json({ 
          success: false, 
          error: 'userId and projectId are required' 
        });
      }
      
      console.log(`🔐 Generating LiveKit token for user: ${userId}, project: ${projectId}`);
      
      // 2. Get user's plan and features from existing helpers
      const featuresData = await helpers.fetchFromSupabase(userId);
      
      if (!featuresData.success) {
        console.warn(`⚠️ Could not fetch features for ${userId}, using defaults`);
      }
      
      // 3. Create JWT payload
      const payload = {
        sub: userId,               // Subject (user ID)
        project_id: projectId,     // Project/Tenant ID
        plan: featuresData.plan || 'starter',
        features: featuresData.features || {
          audio: false,
          video: false,
          screen_share: false,
          image_share: false,
          file_share: false,
          max_participants: 2,
          max_call_minutes: 0
        },
        iat: Math.floor(Date.now() / 1000),      // Issued at
        exp: Math.floor(Date.now() / 1000) + 300 // Expires in 5 minutes
      };
      
      // 4. Get JWT secret from environment
      // Check your .env file for JWT_SECRET or similar
      const secret = process.env.JWT_SECRET || 
                     process.env.JWT_SIGNING_KEY || 
                     'tiledesk-default-secret-change-in-production';
      
      console.log(`📝 Token payload:`, {
        user_id: userId,
        project_id: projectId,
        plan: payload.plan,
        features_count: Object.keys(payload.features).length
      });
      
      // 5. Sign the token
      const token = jwt.sign(payload, secret, { 
        algorithm: 'HS256' 
      });
      
      // 6. Return success response
      res.json({ 
        success: true,
        token,
        expires_in: 300, // 5 minutes in seconds
        user_id: userId,
        project_id: projectId,
        plan: payload.plan,
        features: payload.features,
        generated_at: new Date().toISOString()
      });
      
      console.log(`✅ Token generated for ${userId} (expires in 5 minutes)`);
      
    } catch (error) {
      console.error('🚨 Token generation error:', error);
      res.status(500).json({ 
        success: false, 
        error: error.message,
        code: error.code || 'TOKEN_GENERATION_FAILED'
      });
    }
  });
  
  /**
   * GET /api/livekit/token/verify
   * Verify a token (for testing/debugging)
   */
  router.get('/token/verify', async (req, res) => {
    try {
      const token = req.query.token || req.headers.authorization?.replace('Bearer ', '');
      
      if (!token) {
        return res.status(400).json({ 
          success: false, 
          error: 'Token is required' 
        });
      }
      
      const secret = process.env.JWT_SECRET || 
                     process.env.JWT_SIGNING_KEY || 
                     'tiledesk-default-secret-change-in-production';
      
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'] });
      
      res.json({
        success: true,
        valid: true,
        decoded,
        expires_in: decoded.exp - Math.floor(Date.now() / 1000),
        is_expired: decoded.exp < Math.floor(Date.now() / 1000)
      });
      
    } catch (error) {
      res.status(401).json({
        success: false,
        valid: false,
        error: error.message
      });
    }
  });
  
  return router;
};