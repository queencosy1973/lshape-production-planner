/**
 * Vercel Serverless Function: /api/parse-pdf
 * Direct PDF / Image OCR endpoint for web multi-file uploads.
 */
const PlannerEngine = require('../planner-engine.js');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      service: 'QueenCosy L-Shape PDF Parser API',
      endpoint: '/api/parse-pdf'
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { base64Data, mimeType, fileName } = body;
    if (!base64Data) {
      return res.status(400).json({ ok: false, error: 'Missing base64Data' });
    }

    const cloudCfg = await PlannerEngine.fetchCloudConfig();
    const geminiApiKey = body.geminiApiKey || process.env.GEMINI_API_KEY || cloudCfg.geminiApiKey || '';
    const geminiModel = body.geminiModel || process.env.GEMINI_MODEL || cloudCfg.geminiModel || 'gemini-flash-latest';
    const customFabrics = cloudCfg.fabricCodes || PlannerEngine.DEFAULT_FABRIC_CODES;

    const result = await PlannerEngine.extractOrdersFromPdfWithGemini(
      base64Data,
      mimeType || 'application/pdf',
      geminiApiKey,
      geminiModel,
      customFabrics
    );

    const orders = (result.orders || []).map(o => Object.assign({}, o, {
      source_file: fileName || 'uploaded.pdf',
      source_channel: 'WEB_PDF',
      status: 'PENDING'
    }));

    return res.status(200).json({
      ok: true,
      model: result.model,
      total_pages_detected: result.total_pages_detected,
      orders
    });
  } catch (err) {
    console.error('Parse PDF API Error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
};
