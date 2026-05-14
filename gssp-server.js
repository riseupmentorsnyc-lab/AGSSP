/*
  GSSP CREATOR ARSENAL — Option B Backend Server
  ================================================
  Stack: Node.js + Express
  Deploy to: Render.com (free tier)
  
  HOW TO DEPLOY:
  1. Create a free account at render.com
  2. New → Web Service → connect your GitHub repo
  3. Add environment variables (see below)
  4. Deploy — Render gives you a live URL like https://gssp-server.onrender.com
  
  ENVIRONMENT VARIABLES TO SET IN RENDER:
  - ANTHROPIC_API_KEY  → your Anthropic key (sk-ant-...)
  - FAL_API_KEY        → your fal.ai key (fal-...)
  - ACCESS_CODE        → AGSSP.2023.PAID
  - ALLOWED_ORIGIN     → your Netlify frontend URL (https://your-site.netlify.app)
  
  LOCAL TESTING:
  1. npm install
  2. Create .env file with the variables above
  3. node gssp-server.js
  4. Server runs on http://localhost:3000
*/

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fetch = require('node-fetch');
const rateLimit = require('express-rate-limit');

const app = express();
const PORT = process.env.PORT || 3000;

// ── CORS — only allow your frontend URL ──
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || '*',
  methods: ['POST', 'GET'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

app.use(express.json({ limit: '10kb' }));

// ── RATE LIMITING — prevent abuse ──
const limiter = rateLimit({
  windowMs: 60 * 1000,      // 1 minute
  max: 20,                   // 20 requests per minute per IP
  message: { error: 'Too many requests — slow down and try again in a minute.' }
});
const imageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,                    // 6 images per minute per IP
  message: { error: 'Image generation limit reached — try again in a minute.' }
});
app.use('/api/generate', limiter);
app.use('/api/image', imageLimiter);

// ── ACCESS CODE VERIFICATION ──
function verifyAccess(req, res, next) {
  const code = req.headers['x-access-code'] || req.body?.accessCode;
  if (!code || code !== process.env.ACCESS_CODE) {
    return res.status(401).json({ error: 'Invalid access code.' });
  }
  next();
}

// ── HEALTH CHECK ──
app.get('/health', (req, res) => {
  res.json({ status: 'GSSP Arsenal is live', version: 'B' });
});

// ── TEXT GENERATION — proxies to Anthropic ──
app.post('/api/generate', verifyAccess, async (req, res) => {
  const { prompt, maxTokens = 1500 } = req.body;

  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Prompt is required.' });
  }
  if (prompt.length > 8000) {
    return res.status(400).json({ error: 'Prompt too long.' });
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-opus-4-5',
        max_tokens: Math.min(maxTokens, 2000),
        messages: [{ role: 'user', content: prompt }]
      })
    });

    if (!response.ok) {
      const err = await response.json();
      console.error('Anthropic error:', err);
      return res.status(502).json({ error: 'AI generation failed. Please try again.' });
    }

    const data = await response.json();
    const text = data.content.map(i => i.text || '').join('\n');
    res.json({ text });

  } catch (err) {
    console.error('Generate error:', err);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// ── IMAGE GENERATION — proxies to fal.ai ──
app.post('/api/image', verifyAccess, async (req, res) => {
  const { prompt, width = 1024, height = 1024 } = req.body;

  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'Prompt is required.' });
  }
  if (prompt.length > 2000) {
    return res.status(400).json({ error: 'Prompt too long.' });
  }

  // Validate dimensions
  const validSizes = [[1024,1024],[1280,720],[768,1280]];
  const sizeValid = validSizes.some(([w,h]) => w === width && h === height);
  if (!sizeValid) {
    return res.status(400).json({ error: 'Invalid image dimensions.' });
  }

  try {
    const response = await fetch('https://fal.run/fal-ai/flux/schnell', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Key ${process.env.FAL_API_KEY}`
      },
      body: JSON.stringify({
        prompt,
        image_size: { width, height },
        num_inference_steps: 4,
        num_images: 1,
        enable_safety_checker: true,
        sync_mode: true
      })
    });

    if (!response.ok) {
      const err = await response.text();
      console.error('fal.ai error:', err);
      return res.status(502).json({ error: 'Image generation failed. Please try again.' });
    }

    const data = await response.json();
    const imageUrl = data.images?.[0]?.url || null;

    if (!imageUrl) {
      return res.status(502).json({ error: 'No image returned. Try again.' });
    }

    res.json({ imageUrl });

  } catch (err) {
    console.error('Image error:', err);
    res.status(500).json({ error: 'Server error. Please try again.' });
  }
});

// ── START ──
app.listen(PORT, () => {
  console.log(`✦ GSSP Arsenal Server running on port ${PORT}`);
});
