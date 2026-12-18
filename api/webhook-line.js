/**
 * Vercel Serverless Function: /api/webhook-line
 * Receives PDF files ("ใบปะหน้าพัสดุ & Packing List.pdf") or Label images
 * from LINE Group "ส่งลาเบลประจำวัน" (routed via @231xerkm Smart Group Router),
 * extracts ALL orders via Gemini Native PDF OCR, saves to Pending Queue in Supabase,
 * and replies in LINE Group with FREE replyToken.
 */
const PlannerEngine = require('../planner-engine.js');

const DEFAULT_LINE_CHANNEL_ID = '2012237600';
const DEFAULT_LINE_CHANNEL_SECRET = '2964f7649d6233a5460a866f21f5b64b';
const APP_URL = 'https://lshape-production-planner.vercel.app';

async function mintFreshLineAccessToken(cloudCfg = {}) {
  const clientId = process.env.LINE_CHANNEL_ID || cloudCfg.lineChannelId || DEFAULT_LINE_CHANNEL_ID;
  const clientSecret = process.env.LINE_CHANNEL_SECRET || cloudCfg.lineChannelSecret || DEFAULT_LINE_CHANNEL_SECRET;
  if (!clientId || !clientSecret) return '';

  try {
    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret
    });
    const res = await fetch('https://api.line.me/v2/oauth/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    if (!res.ok) return '';
    const data = await res.json();
    if (data && data.access_token) {
      await PlannerEngine.saveCloudConfig({
        lineChannelId: clientId,
        lineChannelSecret: clientSecret,
        lineChannelAccessToken: data.access_token,
        lineTokenIssuedAt: new Date().toISOString()
      });
      return data.access_token;
    }
  } catch (e) {
    console.warn('Auto mint LINE token warning:', e);
  }
  return '';
}

async function resolveLineAccessToken(cloudCfg = {}, forceRefresh = false) {
  const existing = process.env.LINE_CHANNEL_ACCESS_TOKEN || cloudCfg.lineChannelAccessToken || '';
  if (existing && !forceRefresh) {
    if (cloudCfg.lineTokenIssuedAt) {
      const ageMs = Date.now() - new Date(cloudCfg.lineTokenIssuedAt).getTime();
      if (ageMs > 25 * 24 * 60 * 60 * 1000) {
        const refreshed = await mintFreshLineAccessToken(cloudCfg);
        if (refreshed) return refreshed;
      }
    }
    return existing;
  }
  return await mintFreshLineAccessToken(cloudCfg);
}

async function replyToLine(replyToken, accessToken, textMessage, cloudCfg) {
  if (!replyToken || !accessToken || !textMessage) return;
  try {
    const res = await fetch('https://api.line.me/v2/bot/message/reply', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        replyToken,
        messages: [{ type: 'text', text: textMessage.slice(0, 4800) }]
      })
    });
    if (res.status === 401) {
      const freshToken = await resolveLineAccessToken(cloudCfg, true);
      if (freshToken) {
        await fetch('https://api.line.me/v2/bot/message/reply', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${freshToken}`
          },
          body: JSON.stringify({
            replyToken,
            messages: [{ type: 'text', text: textMessage.slice(0, 4800) }]
          })
        });
      }
    }
  } catch (err) {
    console.warn('LINE reply warning:', err);
  }
}

function formatFriendlyErrorReason(err) {
  const raw = String(err?.message || err || 'ไม่ทราบสาเหตุ');
  const lower = raw.toLowerCase();
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return `โควต้า AI เต็มชั่วคราว (HTTP 429) — รอสัก 1 นาทีแล้วส่งไฟล์ซ้ำ หรือแจ้งผู้ดูแลระบบตรวจสอบคีย์ Gemini`;
  }
  if (lower.includes('401') || lower.includes('403') || lower.includes('api key')) {
    return `คีย์เชื่อมต่อ AI ไม่ถูกต้องหรือหมดอายุ (${raw.slice(0, 90)}) — กรุณาแจ้งผู้ดูแลระบบ`;
  }
  if (lower.includes('503') || lower.includes('500') || lower.includes('overloaded') || lower.includes('unavailable')) {
    return `เซิร์ฟเวอร์ Google AI ขัดข้องชั่วคราว — กรุณารอสักครู่แล้วส่งไฟล์ซ้ำอีกครั้ง`;
  }
  if (lower.includes('45 วินาที') || lower.includes('abort') || lower.includes('timeout')) {
    return `ไฟล์มีขนาดใหญ่หรือหลายหน้ามาก ใช้เวลาอ่านเกิน 45 วินาที — แนะนำแบ่งไฟล์ย่อยหรืออัปโหลดตรงที่หน้าเว็บ`;
  }
  if (lower.includes('json') || lower.includes('unexpected')) {
    return `รูปแบบข้อมูลในไฟล์ซับซ้อน/จำนวนหน้าเยอะจน AI จัดโครงสร้างไม่ครบ — แนะนำอัปโหลดผ่านหน้าเว็บหรือแยกไฟล์`;
  }
  return raw.slice(0, 180);
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Line-Signature');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      service: 'QueenCosy L-Shape Sofa Production Planner LINE PDF Webhook',
      endpoint: '/api/webhook-line',
      message: 'Webhook พร้อมรับไฟล์ PDF ใบปะหน้าพัสดุจากกลุ่ม LINE (ส่งลาเบลประจำวัน)'
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const events = Array.isArray(body.events) ? body.events : [];

    if (events.length === 0) {
      return res.status(200).json({ ok: true, verified: true });
    }

    const cloudCfg = await PlannerEngine.fetchCloudConfig();
    let lineAccessToken = await resolveLineAccessToken(cloudCfg, false);
    const geminiApiKey = process.env.GEMINI_API_KEY || cloudCfg.geminiApiKey || '';
    const geminiModel = process.env.GEMINI_MODEL || cloudCfg.geminiModel || 'gemini-flash-latest';
    const customFabrics = cloudCfg.fabricCodes || PlannerEngine.DEFAULT_FABRIC_CODES;

    for (const event of events) {
      if (!event || event.type !== 'message' || !event.message) continue;

      const msg = event.message;
      const replyToken = event.replyToken;
      let hasReplied = false;

      async function safeReply(text) {
        if (hasReplied) return;
        hasReplied = true;
        await replyToLine(replyToken, lineAccessToken, text, cloudCfg);
      }

      try {
        // CASE 0: UNSUPPORTED NON-PDF FILE SENT IN GROUP (e.g. .xlsx, .docx, .zip)
        if (msg.type === 'file' && !String(msg.fileName || '').toLowerCase().endsWith('.pdf')) {
          const badName = msg.fileName || 'ไฟล์ไม่ทราบชื่อ';
          await safeReply(
            `⚠️ แจ้งเตือน: บอทยังไม่สามารถอ่านไฟล์ "${badName}" ได้\n━━━━━━━━━━━━━━\n❌ สาเหตุ: บอทรองรับเฉพาะไฟล์นามสกุล .PDF และรูปภาพใบลาเบลเท่านั้น\n💡 วิธีแก้ไข: กรุณาแปลงหรือบันทึกเป็นไฟล์ .PDF แล้วส่งเข้ามาในกลุ่มอีกครั้งครับ`
          );
          continue;
        }

        // CASE 1: PDF FILE OR LABEL IMAGE SENT IN LINE GROUP
        const isPdfFile = msg.type === 'file' && String(msg.fileName || '').toLowerCase().endsWith('.pdf');
        const isImageMsg = msg.type === 'image';

        if (isPdfFile || isImageMsg) {
          const sourceFileName = isPdfFile ? (msg.fileName || 'label.pdf') : `LINE_Image_${msg.id}.jpg`;

          if (!lineAccessToken) {
            continue;
          }

          if (!geminiApiKey) {
            await safeReply(
              `🚨 แจ้งเตือน: บอทไม่สามารถอ่านไฟล์ "${sourceFileName}" ได้\n━━━━━━━━━━━━━━\n❌ สาเหตุ: ไม่พบคีย์ AI (Gemini API Key) ในระบบ Cloud\n💡 วิธีแก้ไข: กรุณาแจ้งผู้ดูแลระบบตรวจสอบการตั้งค่าคีย์ AI`
            );
            continue;
          }

          // Guard against oversized files > 15 MB before downloading
          if (msg.fileSize && Number(msg.fileSize) > 15 * 1024 * 1024) {
            const mb = (Number(msg.fileSize) / (1024 * 1024)).toFixed(1);
            await safeReply(
              `🚨 แจ้งเตือน: ไฟล์ "${sourceFileName}" มีขนาดใหญ่เกินไป (${mb} MB)\n━━━━━━━━━━━━━━\n❌ สาเหตุ: เกินขีดจำกัด 15 MB สำหรับการอ่านผ่านบอท LINE\n💡 วิธีแก้ไข: แนะนำให้แบ่งไฟล์ PDF เป็นไฟล์ย่อย หรืออัปโหลดโดยตรงที่หน้าเว็บ:\n${APP_URL}`
            );
            continue;
          }

          let contentRes = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(msg.id)}/content`, {
            method: 'GET',
            headers: { 'Authorization': `Bearer ${lineAccessToken}` }
          });

          if (contentRes.status === 401) {
            const freshToken = await resolveLineAccessToken(cloudCfg, true);
            if (freshToken) {
              lineAccessToken = freshToken;
              contentRes = await fetch(`https://api-data.line.me/v2/bot/message/${encodeURIComponent(msg.id)}/content`, {
                method: 'GET',
                headers: { 'Authorization': `Bearer ${lineAccessToken}` }
              });
            }
          }

          if (!contentRes.ok) {
            await safeReply(
              `🚨 แจ้งเตือน: ดาวน์โหลดไฟล์ "${sourceFileName}" จาก LINE ไม่สำเร็จ (HTTP ${contentRes.status})\n━━━━━━━━━━━━━━\n❌ สาเหตุ: ไฟล์อาจหมดอายุ หรือระบบ LINE ขัดข้องชั่วคราว\n💡 วิธีแก้ไข: กรุณาส่งไฟล์ซ้ำอีกครั้ง หรืออัปโหลดตรงที่หน้าเว็บ:\n${APP_URL}`
            );
            continue;
          }

          const mimeType = isPdfFile
            ? 'application/pdf'
            : (contentRes.headers.get('content-type') || 'image/jpeg');
          const arrayBuf = await contentRes.arrayBuffer();
          const fileSizeKB = Math.round(arrayBuf.byteLength / 1024);
          if (arrayBuf.byteLength === 0) {
            await safeReply(
              `🚨 แจ้งเตือน: ไฟล์ "${sourceFileName}" เป็นไฟล์ว่าง (0 KB)\n💡 วิธีแก้ไข: กรุณาตรวจสอบไฟล์ต้นฉบับแล้วส่งเข้ามาใหม่อีกครั้งครับ`
            );
            continue;
          }
          const base64Data = Buffer.from(arrayBuf).toString('base64');

          let extractedOrders = [];
          let totalPagesDetected = 0;
          let chunkWarnings = [];
          let ocrError = null;
          try {
            const result = await PlannerEngine.extractOrdersFromPdfWithGemini(
              base64Data,
              mimeType,
              geminiApiKey,
              geminiModel,
              customFabrics
            );
            extractedOrders = result.orders || [];
            totalPagesDetected = result.total_pages_detected || 0;
            chunkWarnings = Array.isArray(result.chunk_warnings) ? result.chunk_warnings : [];
          } catch (err) {
            ocrError = err;
          }

          if (ocrError || extractedOrders.length === 0) {
            const friendlyReason = ocrError
              ? formatFriendlyErrorReason(ocrError)
              : 'ไม่พบข้อมูลใบปะหน้าพัสดุ/คำสั่งซื้อในไฟล์นี้ (อาจเป็นเอกสารอื่นหรือไฟล์ไม่ชัดเจน)';
            await safeReply(
              `🚨 แจ้งเตือน: บอทอ่านไฟล์ "${sourceFileName}" (${fileSizeKB} KB) ไม่สำเร็จ\n━━━━━━━━━━━━━━\n❌ สาเหตุ: ${friendlyReason}\n💡 วิธีแก้ไข: ลองส่งไฟล์ซ้ำ (หากไฟล์ใหญ่หลายสิบหน้าให้แบ่งไฟล์) หรืออัปโหลดตรงที่หน้าเว็บ:\n${APP_URL}`
            );
            continue;
          }

          // Check existing orders in cloud to avoid duplicate entries for the exact same Order ID
          const existingOrders = await PlannerEngine.fetchOrdersFromCloud();
          const existingOrderIds = new Set(
            existingOrders.map(x => String(x.order_id || '').trim().toLowerCase()).filter(Boolean)
          );

          const toSave = [];
          let skippedDuplicates = 0;
          for (const ord of extractedOrders) {
            const oidLower = String(ord.order_id || '').trim().toLowerCase();
            if (oidLower && existingOrderIds.has(oidLower)) {
              skippedDuplicates++;
              continue;
            }
            if (oidLower) existingOrderIds.add(oidLower);
            ord.source_file = sourceFileName;
            ord.source_channel = isPdfFile ? 'LINE_PDF' : 'LINE_IMAGE';
            ord.status = 'PENDING';
            toSave.push(ord);
          }

          if (toSave.length > 0) {
            const savedOk = await PlannerEngine.saveOrdersBatchToCloud(toSave);
            if (!savedOk) {
              await safeReply(
                `🚨 แจ้งเตือนสำคัญ: บอทอ่านไฟล์ "${sourceFileName}" ได้ ${toSave.length} ออเดอร์ แต่บันทึกขึ้นฐานข้อมูล Cloud ไม่สำเร็จ!\n━━━━━━━━━━━━━━\n❌ สาเหตุ: ฐานข้อมูล Supabase ปฏิเสธการบันทึกหรือขัดข้องชั่วคราว\n💡 วิธีแก้ไข: กรุณาส่งไฟล์นี้ซ้ำอีกครั้ง หรืออัปโหลดผ่านหน้าเว็บและแจ้งผู้ดูแลระบบ:\n${APP_URL}`
              );
              continue;
            }
          }

          const lshapeCount = toSave.filter(o => o.is_lshape).length;
          const otherCount = toSave.length - lshapeCount;

          const previewLines = toSave.slice(0, 8).map((o, idx) => {
            const tag = o.is_lshape ? `🛋️ ${o.corner}` : `📦 ${o.corner}`;
            return `${idx + 1}. ${o.customer_display} | ${o.fabric_code} | ${tag}${o.ship_by_display ? ` | ส่งไม่เกิน ${o.ship_by_display}` : ''}`;
          });
          if (toSave.length > 8) {
            previewLines.push(`... และอีก ${toSave.length - 8} รายการ`);
          }

          const pageInfoStr = totalPagesDetected > 1 ? ` • ${totalPagesDetected} หน้า` : '';
          const replyLines = [
            `📄 อ่านไฟล์ "${sourceFileName}" (${fileSizeKB} KB${pageInfoStr}) เข้าคิวรออนุมัติแล้ว!`,
            `━━━━━━━━━━━━━━`,
            `✅ เพิ่มเข้าคิวใหม่: ${toSave.length} ออเดอร์ (🛋️ ตัวแอล ${lshapeCount} | 📦 รุ่นอื่น ${otherCount})`,
            skippedDuplicates > 0 ? `ℹ️ ข้ามรายการซ้ำที่มีอยู่แล้ว: ${skippedDuplicates} ออเดอร์` : null,
            chunkWarnings.length > 0 ? `⚠️ แจ้งเตือนบางช่วงหน้าอ่านไม่สมบูรณ์: ${chunkWarnings.join(' ; ').slice(0, 180)}` : null,
            ...previewLines,
            `━━━━━━━━━━━━━━`,
            `⏳ กดเลือกอนุมัติ & ส่งออก Excel ได้ที่:`,
            APP_URL
          ].filter(Boolean);

          await safeReply(replyLines.join('\n'));
        }

        // CASE 2: TEXT COMMAND OR @MENTION IN GROUP
        else if (msg.type === 'text') {
          const text = String(msg.text || '').trim();
          const isMentioned =
            text.includes('@บอทรับบิล') ||
            text.toLowerCase().includes('queencosy') ||
            Boolean(msg.mention && Array.isArray(msg.mention.mentionees) && msg.mention.mentionees.some(m => m.isSelf));

          const isStatusCommand =
            ['เช็คแผน', 'สรุปตัวแอล', 'คิวผลิต', 'เช็คคิวผลิต'].includes(text) ||
            text.includes('เช็คแผน') ||
            text.includes('คิวผลิต') ||
            text.includes('สรุปตัวแอล');

          const isReadOldFilesAsk =
            text.includes('อ่านไฟล์') ||
            text.includes('อ่านบิล') ||
            text.includes('อ่านลาเบล') ||
            text.includes('ย้อนหลัง');

          if (isStatusCommand || isMentioned || isReadOldFilesAsk) {
            const allOrders = await PlannerEngine.fetchOrdersFromCloud();
            const pending = allOrders.filter(o => o.status === 'PENDING');
            const pendingL = pending.filter(o => o.is_lshape);
            const approved = allOrders.filter(o => o.status === 'APPROVED');

            const todayBkk = PlannerEngine.getBangkokDateParts(new Date().toISOString());
            const todayOrders = allOrders.filter(o => {
              const p = PlannerEngine.getBangkokDateParts(o.created_at);
              return p.dateIso === todayBkk.dateIso;
            });
            const todayL = todayOrders.filter(o => o.is_lshape).length;

            const lines = [
              `🤖 บอทวางแผนผลิตโซฟาตัวแอลพร้อมทำงานครับ!`,
              `━━━━━━━━━━━━━━`,
              `📅 วันนี้ (${todayBkk.dateThai}) บอทอ่านเข้าแล้ว: ${todayOrders.length} ออเดอร์ (🛋️ ตัวแอล ${todayL} | 📦 รุ่นอื่น ${todayOrders.length - todayL})`,
              `⏳ คิวรออนุมัติทั้งหมด (Pending): ${pending.length} รายการ (ตัวแอล ${pendingL.length} | รุ่นอื่น ${pending.length - pendingL.length})`,
              `✅ อนุมัติลงแผนแล้ว: ${approved.length} รายการ`
            ];

            if (isReadOldFilesAsk || isMentioned) {
              lines.push(
                `━━━━━━━━━━━━━━`,
                `📌 วิธีให้บอทอ่านไฟล์ PDF:`,
                `• ไฟล์ใหม่ที่ส่งลงกลุ่มตอนนี้ ➔ บอทจะอ่านให้อัตโนมัติทันที (ไม่ต้องแท็กเรียก)`,
                `• ไฟล์เก่าที่ส่งไว้ก่อนดึงบอทเข้ากลุ่ม ➔ ระบบ LINE ไม่อนุญาตให้บอทย้อนอ่านแชทเก่าครับ ให้กด "Share ส่งไฟล์ซ้ำลงกลุ่ม" หรือเซฟแล้วลากหลายไฟล์พร้อมกันไปวางบนหน้าเว็บได้เลยครับ`
              );
            }

            lines.push(
              `━━━━━━━━━━━━━━`,
              `🔗 เปิดหน้าเว็บอนุมัติ & โหลด Excel:`,
              APP_URL
            );

            await safeReply(lines.join('\n'));
          }
        }
      } catch (eventErr) {
        console.error('L-Shape Event Processing Error:', eventErr);
        if (msg.type === 'file' || msg.type === 'image') {
          const fname = msg.fileName || 'ไฟล์/รูปภาพ';
          await safeReply(
            `🚨 แจ้งเตือนระบบขัดข้องระหว่างอ่าน "${fname}"\n━━━━━━━━━━━━━━\n❌ สาเหตุ: ${formatFriendlyErrorReason(eventErr)}\n💡 วิธีแก้ไข: กรุณาลองส่งไฟล์ซ้ำอีกครั้ง หรืออัปโหลดโดยตรงที่หน้าเว็บ:\n${APP_URL}`
          );
        }
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('L-Shape LINE Webhook Error:', err);
    return res.status(200).json({ ok: false, error: err.message });
  }
};
