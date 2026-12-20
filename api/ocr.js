import { requireUser, sendError } from './_lib/auth.js';

export const config = { api: { bodyParser: { sizeLimit: '10mb' } } };

// 로그인한 활성 직원만 호출 가능 (외부에서 Anthropic API 키를 쓰지 못하게 차단)
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST만 허용됩니다.' });
  try {
    await requireUser(req);
  } catch (e) {
    return sendError(res, e);
  }

  try {
    const { image, mediaType, prompt } = req.body || {};
    if (!image || !prompt) return res.status(400).json({ error: '이미지와 요청 내용이 필요합니다.' });

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) return res.status(500).json({ error: '서버 설정 오류: ANTHROPIC_API_KEY 환경변수가 없습니다.' });

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 800,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType || 'image/jpeg', data: image } },
            { type: 'text', text: prompt }
          ]
        }]
      })
    });

    const rawText = await response.text();
    if (!response.ok) console.error('Anthropic status:', response.status);

    try {
      const data = JSON.parse(rawText);
      return res.status(response.ok ? 200 : response.status).json(data);
    } catch(e) {
      return res.status(502).json({ error: 'Parse error', raw: rawText.slice(0,200) });
    }

  } catch (error) {
    console.error('Handler error:', error.message);
    return res.status(500).json({ error: error.message });
  }
}