/**
 * QueenCosy L-Shape Sofa Production Planner Engine
 * Handles PDF Label AI OCR (Gemini Native PDF Vision), Fabric Code Mapping,
 * Thai Date Formatting, L-Shape Corner Detection, and Supabase Cloud Persistence.
 * Works in both Browser (window.PlannerEngine) and Node.js Serverless (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PlannerEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_SUPABASE_URL = 'https://yercmidyvfetvbbrewlf.supabase.co';
  const DEFAULT_SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InllcmNtaWR5dmZldHZiYnJld2xmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg2MTA4MzUsImV4cCI6MjEwNDE4NjgzNX0.7tGbXNoogdLh6UQOJBJe9MABmY7W5J1aixPLJSXGSGk';
  const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

  // Official QueenCosy Fabric Code Directory (synced with 00_MASTER_DATABASE)
  const DEFAULT_FABRIC_CODES = [
    // ผ้านาโน (736B)
    {
      code: '736B-01 นาโนน้ำตาลทอง',
      group: 'นาโน',
      aliases: ['736b-01', '736b01', 'นาโนน้ำตาลทอง', 'น้ำตาลทอง', 'นาโน น้ำตาลทอง', 'ผ้านาโนน้ำตาลทอง']
    },
    {
      code: '736B-02 นาโนเทาเข้ม',
      group: 'นาโน',
      aliases: ['736b-02', '736b02', 'นาโนเทาเข้ม', 'เทาเข้ม', 'นาโน เทาเข้ม', 'ผ้านาโนเทาเข้ม']
    },
    {
      code: '736B-04 นาโนฟ้าเทา',
      group: 'นาโน',
      aliases: ['736b-04', '736b04', 'นาโนฟ้าเทา', 'ฟ้าเทา', 'นาโน ฟ้าเทา', 'ผ้านาโนฟ้าเทา']
    },
    // ผ้าหนัง (PQ002C)
    {
      code: 'PQ002C-1 หนังขาว',
      group: 'หนัง',
      aliases: ['pq002c-1', 'pq002c-01', 'หนังขาว', 'ขาวเรียบ', 'หนังสีขาว', 'สีขาว']
    },
    {
      code: 'PQ002C-6 หนังครีม',
      group: 'หนัง',
      aliases: ['pq002c-6', 'pq002c-06', 'หนังครีม', 'ครีมเรียบ', 'หนังสีครีม', 'สีครีม']
    },
    {
      code: 'PQ002C-12 หนังน้ำตาล',
      group: 'หนัง',
      aliases: ['pq002c-12', 'หนังน้ำตาล', 'น้ำตาลเรียบ', 'หนังสีน้ำตาล', 'น้ำตาลหนัง']
    },
    {
      code: 'PQ002C-17 หนังดำ',
      group: 'หนัง',
      aliases: ['pq002c-17', 'หนังดำ', 'ดำเรียบ', 'หนังสีดำ', 'สีดำ']
    },
    {
      code: 'PQ002C-19 หนังชา',
      group: 'หนัง',
      aliases: ['pq002c-19', 'หนังชา', 'ชาเรียบ', 'สีชา', 'ชานม']
    },
    {
      code: 'PQ002C-46 หนังเทา',
      group: 'หนัง',
      aliases: ['pq002c-46', 'หนังเทา', 'เทาเรียบ', 'หนังสีเทา']
    },
    {
      code: 'PQ002C-48 หนังมอคค่า',
      group: 'หนัง',
      aliases: ['pq002c-48', 'หนังมอคค่า', 'มอคค่า', 'สีมอคค่า']
    },
    // ผ้าฮอลแลนด์ (337 / MJ337)
    {
      code: '337-7 ฮอลแลนด์น้ำตาล',
      group: 'ฮอลแลนด์',
      aliases: ['337-7', 'mj337-7', 'ฮอลแลนด์น้ำตาล', 'ผ้าฮอลแลนด์น้ำตาล', 'กำมะหยี่น้ำตาล', 'ผ้ากำมะหยี่น้ำตาล']
    },
    {
      code: '337-14 ฮอลแลนด์เขียว',
      group: 'ฮอลแลนด์',
      aliases: ['337-14', 'mj337-14', 'ฮอลแลนด์เขียว', 'ผ้าฮอลแลนด์เขียว', 'กำมะหยี่เขียว']
    },
    {
      code: '337-22 ฮอลแลนด์โรสโกลด์',
      group: 'ฮอลแลนด์',
      aliases: ['337-22', 'mj337-22', 'ฮอลแลนด์โรสโกลด์', 'โรสโกลด์', 'ชมพูโรสโกลด์']
    },
    {
      code: '337-23 ฮอลแลนด์แดงมะเหมี่ยว',
      group: 'ฮอลแลนด์',
      aliases: ['337-23', 'mj337-23', 'ฮอลแลนด์แดง', 'แดงมะเหมี่ยว', 'กำมะหยี่แดง']
    },
    {
      code: '337-29 ฮอลแลนด์เทา',
      group: 'ฮอลแลนด์',
      aliases: ['337-29', 'mj337-29', 'ฮอลแลนด์เทา', 'ผ้าฮอลแลนด์เทา', 'กำมะหยี่เทา']
    },
    {
      code: '337-31 ฮอลแลนด์น้ำเงิน',
      group: 'ฮอลแลนด์',
      aliases: ['337-31', 'mj337-31', 'ฮอลแลนด์น้ำเงิน', 'ผ้าฮอลแลนด์น้ำเงิน', 'กำมะหยี่น้ำเงิน', 'สีน้ำเงิน']
    },
    // ผ้าลูกฟูก (MJ356)
    {
      code: 'MJ356-1a ลูกฟูกครีม',
      group: 'ลูกฟูก',
      aliases: ['mj356-1a', '356-1a', 'ลูกฟูกครีม', 'ผ้าลูกฟูก ครีม', 'ผ้าลูกฟูกครีม']
    },
    {
      code: 'MJ356-2a ลูกฟูกเขียว',
      group: 'ลูกฟูก',
      aliases: ['mj356-2a', '356-2a', 'ลูกฟูกเขียว', 'ผ้าลูกฟูก เขียว', 'ผ้าลูกฟูกเขียว']
    },
    {
      code: 'MJ356-3a ลูกฟูกเทา',
      group: 'ลูกฟูก',
      aliases: ['mj356-3a', '356-3a', 'ลูกฟูกเทา', 'ผ้าลูกฟูก เทา', 'ผ้าลูกฟูกเทา']
    },
    {
      code: 'MJ356-4a ลูกฟูกน้ำตาล',
      group: 'ลูกฟูก',
      aliases: ['mj356-4a', '356-4a', 'ลูกฟูกน้ำตาล', 'ผ้าลูกฟูก น้ำตาล', 'ผ้าลูกฟูกน้ำตาล']
    }
  ];

  // Default Workers / Production Teams from real production sheet
  const DEFAULT_WORKERS = ['ไท', 'คูมิส', 'ไซ', 'ตูช่วย'];

  const THAI_MONTHS_SHORT = [
    'มค.', 'กพ.', 'มีค.', 'เมย.', 'พค.', 'มิย.',
    'กค.', 'สค.', 'กย.', 'ตค.', 'พย.', 'ธค.'
  ];

  const THAI_MONTHS_FULL = [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ];

  const THAI_DAYS_FULL = [
    'อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'
  ];

  // ===========================================================================
  // 1. DATE & TEXT FORMATTERS (EXACT FORMAT OF QUEEN COSY PRODUCTION SHEET)
  // ===========================================================================

  function getBangkokDateParts(isoStr) {
    const dt = isoStr ? new Date(isoStr) : new Date();
    if (isNaN(dt.getTime())) {
      return { dateIso: '', dateThai: '-', timeThai: '' };
    }
    const bkk = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
    const y = bkk.getUTCFullYear();
    const m = bkk.getUTCMonth();
    const d = bkk.getUTCDate();
    const hh = String(bkk.getUTCHours()).padStart(2, '0');
    const mm = String(bkk.getUTCMinutes()).padStart(2, '0');
    const be2 = String(y + 543).slice(-2);
    return {
      dateIso: `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      dateThai: `${d} ${THAI_MONTHS_SHORT[m]}${be2}`,
      timeThai: `${hh}:${mm} น.`
    };
  }

  function getDefaultPlanTitle(baseDate) {
    const dt = baseDate ? new Date(baseDate) : new Date();
    const next = new Date(dt.getTime() + 24 * 60 * 60 * 1000);
    const d1 = THAI_DAYS_FULL[dt.getDay()];
    const d2 = THAI_DAYS_FULL[next.getDay()];
    const beYear = next.getFullYear() < 2400 ? next.getFullYear() + 543 : next.getFullYear();
    return `ผลิต${d1}ที่ ${dt.getDate()} ส่ง${d2}ที่ ${next.getDate()} ${THAI_MONTHS_FULL[next.getMonth()]} ${beYear}`;
  }

  /**
   * Normalizes date strings ('30-12-2026', '2026-12-30', '30/12/2569', '19 ธค.69')
   * into ISO CE ('2026-12-30') and Thai short sheet format ('30 ธค.69')
   */
  function parseAndFormatThaiShortDate(rawStr) {
    if (!rawStr) return { iso: '', shortThai: '' };
    const s = String(rawStr).trim();
    if (!s) return { iso: '', shortThai: '' };

    // Already in short Thai format like "19 ธค.69" or "19 ธ.ค. 69"
    const thaiMatch = s.match(/(\d{1,2})\s*([ก-ฮ]+\.?[ก-ฮ]*\.?)\s*(\d{2,4})/);
    if (thaiMatch) {
      const day = parseInt(thaiMatch[1], 10);
      const mText = thaiMatch[2].replace(/\./g, '').trim();
      let yr = parseInt(thaiMatch[3], 10);
      const mIdx = THAI_MONTHS_SHORT.findIndex(m => m.replace(/\./g, '') === mText || mText.startsWith(m.replace(/\./g, '')));
      if (mIdx !== -1 && day >= 1 && day <= 31) {
        if (yr < 100) yr = 2500 + yr;
        const ceYear = yr >= 2400 ? yr - 543 : yr;
        const be2 = String(ceYear + 543).slice(-2);
        return {
          iso: `${ceYear}-${String(mIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
          shortThai: `${day} ${THAI_MONTHS_SHORT[mIdx]}${be2}`
        };
      }
    }

    // Numeric date: DD-MM-YYYY, YYYY-MM-DD, DD/MM/YY
    const clean = s.replace(/[^\d\/\-]/g, ' ').trim().split(/\s+/)[0] || '';
    const parts = clean.split(/[\/\-]/).filter(Boolean);
    if (parts.length !== 3) {
      return { iso: '', shortThai: s };
    }

    let y, m, d;
    if (parts[0].length === 4) {
      y = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      d = parseInt(parts[2], 10);
    } else {
      d = parseInt(parts[0], 10);
      m = parseInt(parts[1], 10);
      y = parseInt(parts[2], 10);
    }

    if (m > 12 && d <= 12) {
      const tmp = d;
      d = m;
      m = tmp;
    }

    if (y < 100) {
      y = y >= 55 ? 2500 + y - 543 : 2000 + y;
    } else if (y >= 2400) {
      y = y - 543;
    }

    if (isNaN(y) || isNaN(m) || isNaN(d) || m < 1 || m > 12 || d < 1 || d > 31) {
      return { iso: '', shortThai: s };
    }

    const be2 = String(y + 543).slice(-2);
    return {
      iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      shortThai: `${d} ${THAI_MONTHS_SHORT[m - 1]}${be2}`
    };
  }

  function cleanProvinceName(prov) {
    let p = String(prov || '').trim();
    p = p.replace(/^จังหวัด\s*/i, '').replace(/^จ\.\s*/i, '').trim();
    if (p === 'กรุงเทพมหานคร' || p.toLowerCase() === 'bangkok') return 'กรุงเทพฯ';
    return p;
  }

  function formatCustomerWithProvince(customerName, province) {
    const name = String(customerName || '').trim();
    const prov = cleanProvinceName(province);
    if (!name && !prov) return '-';
    if (!prov) return name;
    if (name.includes(prov)) return name;
    return `${name} - ${prov}`;
  }

  function normalizePlatform(rawPlatform, orderId) {
    const s = String(rawPlatform || '').toLowerCase();
    const oid = String(orderId || '').trim();
    if (s.includes('tiktok') || s.includes('tt')) return 'TikTok';
    if (s.includes('shopee')) return 'Shopee';
    if (s.includes('lazada') || s.includes('laz')) return 'Lazada';
    if (s.includes('line') || s.includes('เพจ') || s.includes('fb')) return 'เพจ/LINE';
    // Infer from Order ID format
    if (/^58\d{15,18}$/.test(oid) || /^\d{18}$/.test(oid)) return 'TikTok';
    if (/^\d{6}[A-Z0-9]{8}$/.test(oid)) return 'Shopee';
    return rawPlatform ? String(rawPlatform).trim() : 'TikTok';
  }

  function normalizeCarrier(rawCarrier, trackingId) {
    const s = String(rawCarrier || '').toLowerCase();
    const trk = String(trackingId || '').toUpperCase();
    if (s.includes('best')) return 'Best';
    if (s.includes('flash')) return 'Flash';
    if (s.includes('j&t') || s.includes('jnt')) return 'J&T';
    if (s.includes('spx') || s.includes('shopee express')) return 'SPX';
    if (s.includes('kerry') || s.includes('kex')) return 'Kerry';
    if (s.includes('tp') || s.includes('ทีพี')) return 'TP';
    if (s.includes('nim')) return 'Nim';
    if (s.includes('dhl')) return 'DHL';
    if (s.includes('ems') || s.includes('ไปรษณีย์')) return 'EMS';
    if (trk.startsWith('668') || trk.startsWith('778')) return 'Best';
    if (trk.startsWith('TH')) return 'Flash';
    if (trk.startsWith('SPX')) return 'SPX';
    return rawCarrier ? String(rawCarrier).trim() : 'Best';
  }

  // ===========================================================================
  // 2. FABRIC CODE MAPPER & L-SHAPE DETECTOR
  // ===========================================================================

  function escapeRegex(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function hasExactCodeToken(textLower, tokenLower) {
    if (!tokenLower || tokenLower.length < 4) return false;
    // Strict boundary check so "pq002c-1" NEVER matches "pq002c-12", "pq002c-17", or "pq002c-19"!
    const re = new RegExp(`(?<![a-z0-9])${escapeRegex(tokenLower)}(?![a-z0-9])`, 'i');
    return re.test(textLower);
  }

  function matchFabricCode(variantRaw, productName, customFabricList) {
    const list = Array.isArray(customFabricList) && customFabricList.length > 0
      ? customFabricList
      : DEFAULT_FABRIC_CODES;
    const raw = String(variantRaw || '').trim();
    const prod = String(productName || '').trim();
    const combined = `${raw} ${prod}`.toLowerCase();

    // 1. Direct code match — SORTED LONGEST FIRST + STRICT BOUNDARY CHECK!
    // Prevents "pq002c-1" from ever hijacking "pq002c-12", "pq002c-17", "pq002c-19"
    const codeEntries = list
      .map(f => ({
        code: f.code,
        token: String(f.code || '').split(/\s+/)[0].toLowerCase()
      }))
      .filter(x => x.token.length >= 4)
      .sort((a, b) => b.token.length - a.token.length);

    for (const entry of codeEntries) {
      if (hasExactCodeToken(combined, entry.token)) {
        return entry.code;
      }
    }

    // 2. Context-aware family + color disambiguation (ลูกฟูก / หนัง PVC / นาโน / ฮอลแลนด์)
    const isCorduroy = combined.includes('ลูกฟูก') || combined.includes('mncf') || combined.includes('mj356');
    const isLeather = combined.includes('หนัง') || combined.includes('pvc') || combined.includes('พีวีซี') || combined.includes('เรียบ') || combined.includes('pq002');
    const isNano = combined.includes('นาโน') || combined.includes('mnn') || combined.includes('736b');
    const isHolland = combined.includes('ฮอลแลนด์') || combined.includes('mnh') || combined.includes('กำมะหยี่') || combined.includes('337');

    if (isCorduroy) {
      if (combined.includes('ครีม')) return 'MJ356-1a ลูกฟูกครีม';
      if (combined.includes('เขียว')) return 'MJ356-2a ลูกฟูกเขียว';
      if (combined.includes('เทา')) return 'MJ356-3a ลูกฟูกเทา';
      if (combined.includes('น้ำตาล')) return 'MJ356-4a ลูกฟูกน้ำตาล';
    }
    if (isLeather) {
      if (combined.includes('น้ำตาล')) return 'PQ002C-12 หนังน้ำตาล';
      if (combined.includes('ดำ')) return 'PQ002C-17 หนังดำ';
      if (combined.includes('มอคค่า')) return 'PQ002C-48 หนังมอคค่า';
      if (combined.includes('เทา')) return 'PQ002C-46 หนังเทา';
      if (combined.includes('ครีม')) return 'PQ002C-6 หนังครีม';
      if (combined.includes('ชา')) return 'PQ002C-19 หนังชา';
      if (combined.includes('ขาว')) return 'PQ002C-1 หนังขาว';
    }
    if (isNano) {
      if (combined.includes('น้ำตาลทอง') || combined.includes('น้ำตาล')) return '736B-01 นาโนน้ำตาลทอง';
      if (combined.includes('เทาเข้ม')) return '736B-02 นาโนเทาเข้ม';
      if (combined.includes('ฟ้าเทา') || combined.includes('ฟ้า')) return '736B-04 นาโนฟ้าเทา';
    }
    if (isHolland) {
      if (combined.includes('น้ำตาล')) return '337-7 ฮอลแลนด์น้ำตาล';
      if (combined.includes('เขียว')) return '337-14 ฮอลแลนด์เขียว';
      if (combined.includes('โรสโกลด์')) return '337-22 ฮอลแลนด์โรสโกลด์';
      if (combined.includes('แดง')) return '337-23 ฮอลแลนด์แดงมะเหมี่ยว';
      if (combined.includes('เทา')) return '337-29 ฮอลแลนด์เทา';
      if (combined.includes('น้ำเงิน')) return '337-31 ฮอลแลนด์น้ำเงิน';
    }

    // 3. Alias match (longest alias first; alphanumeric code aliases use strict boundary)
    const allPairs = [];
    for (const f of list) {
      const aliases = Array.isArray(f.aliases) ? f.aliases : [];
      for (const a of aliases) {
        if (a && String(a).trim()) {
          allPairs.push({ alias: String(a).trim().toLowerCase(), code: f.code });
        }
      }
    }
    allPairs.sort((a, b) => b.alias.length - a.alias.length);

    for (const pair of allPairs) {
      const isAsciiCode = /^[a-z0-9\-]+$/.test(pair.alias);
      if (isAsciiCode) {
        if (hasExactCodeToken(combined, pair.alias)) return pair.code;
      } else if (combined.includes(pair.alias)) {
        return pair.code;
      }
    }

    // 4. Fallback: keep clean variant text
    return raw || '-';
  }

  function detectLShapeAndCorner(productName, variantRaw, aiCorner, aiIsLShape) {
    const combined = `${String(productName || '')} ${String(variantRaw || '')} ${String(aiCorner || '')}`.toLowerCase();

    const hasLeft =
      combined.includes('แอลซ้าย') ||
      combined.includes('มุมซ้าย') ||
      combined.includes('เบดซ้าย') ||
      combined.includes('l-ซ้าย') ||
      combined.includes('l ซ้าย') ||
      combined.includes('ตัวแอลซ้าย') ||
      combined.includes('ซ้าย') && (combined.includes('แอล') || combined.includes('เข้ามุม') || combined.includes('l-shape') || combined.includes('l shape'));

    const hasRight =
      combined.includes('แอลขวา') ||
      combined.includes('มุมขวา') ||
      combined.includes('เบดขวา') ||
      combined.includes('l-ขวา') ||
      combined.includes('l ขวา') ||
      combined.includes('ตัวแอลขวา') ||
      combined.includes('ขวา') && (combined.includes('แอล') || combined.includes('เข้ามุม') || combined.includes('l-shape') || combined.includes('l shape'));

    const explicitLShape =
      hasLeft ||
      hasRight ||
      combined.includes('ตัวแอล') ||
      combined.includes('ตัว l') ||
      combined.includes('ทรง l') ||
      combined.includes('l-shape') ||
      combined.includes('l shape') ||
      combined.includes('เข้ามุม') ||
      combined.includes('โซฟาแอล') ||
      combined.includes('แอลเชฟ') ||
      combined.includes('l-ซ้าย') ||
      combined.includes('l-ขวา') ||
      combined.includes('-l-') ||
      Boolean(aiIsLShape);

    if (hasLeft) {
      return { is_lshape: true, corner: 'แอลซ้าย' };
    }
    if (hasRight) {
      return { is_lshape: true, corner: 'แอลขวา' };
    }
    if (explicitLShape) {
      return { is_lshape: true, corner: 'แอล (รอระบุซ้าย/ขวา)' };
    }

    // Non-L-Shape item (e.g. BS3, BS2, LN3, สตูล, โซฟา 3 ที่นั่ง)
    let modelTag = 'รุ่นอื่น (ไม่ใช่ตัวแอล)';
    const modelMatch = String(productName || '').match(/\(([A-Za-z0-9\-]+)\)/);
    if (modelMatch) {
      modelTag = `รุ่นอื่น (${modelMatch[1].toUpperCase()})`;
    } else if (combined.includes('3 ที่นั่ง') || combined.includes('3ที่นั่ง')) {
      modelTag = 'รุ่นอื่น (3 ที่นั่ง)';
    } else if (combined.includes('2 ที่นั่ง') || combined.includes('2ที่นั่ง')) {
      modelTag = 'รุ่นอื่น (2 ที่นั่ง)';
    } else if (combined.includes('สตูล')) {
      modelTag = 'รุ่นอื่น (สตูล)';
    }

    return { is_lshape: false, corner: modelTag };
  }

  // ===========================================================================
  // 3. GEMINI NATIVE PDF & IMAGE AI OCR ENGINE
  // ===========================================================================

  function buildPdfLabelPrompt(customFabrics) {
    const fabrics = Array.isArray(customFabrics) && customFabrics.length > 0
      ? customFabrics
      : DEFAULT_FABRIC_CODES;
    const fabricRef = fabrics.map(f => `- "${f.code}" (คำที่พบในลาเบล: ${(f.aliases || []).join(', ')})`).join('\n');

    return `คุณคือระบบ AI อ่านใบปะหน้าพัสดุ (Shipping Label & Packing List PDF) ของโรงงานผลิตโซฟา "QueenCosy"
หน้าที่ของคุณคืออ่านข้อมูลจากไฟล์ PDF (ซึ่งอาจมี 1 หน้า หรือหลายหน้า/หลายออเดอร์รวมกันในไฟล์เดียว) แล้วดึง **ทุกคำสั่งซื้อ** ออกมาเป็น JSON Array ที่แม่นยำ 100%

ตารางรหัสผ้ามาตรฐานของโรงงาน QueenCosy สำหรับจับคู่ (Fabric Code Directory):
${fabricRef}

กฎเหล็กในการอ่านไฟล์ PDF ใบปะหน้าพัสดุ:
1. **อ่านครบทุกหน้า / ทุกคำสั่งซื้อ:**
   - หากไฟล์ PDF มีหลายหน้า เช่น หน้า 1 เป็นใบปะหน้า และหน้า 2 เป็น Packing List ของเลขคำสั่งซื้อ (Order ID) เดียวกัน ให้ **รวมข้อมูลทั้งสองหน้าเข้าเป็นออเดอร์เดียว** (อย่าซ้ำกัน)
   - หาก 1 คำสั่งซื้อมีสินค้าหลายรายการ (เช่น สั่ง 2 ชิ้น หรือ 2 สี) หรือหลายหน้าเป็นคนละ Order ID ให้แยกออกมาให้ครบทุกออเดอร์
2. **ชื่อผู้รับ และ จังหวัด (customer_name & province):**
   - ดึงชื่อ-นามสกุล หรือ Username ผู้รับ (TO) ให้ครบถ้วน (ตัดคำว่า "ผู้รับ (TO)" ออก)
   - ดึงชื่อจังหวัดปลายทางจากที่อยู่ผู้รับ (เช่น "บุรีรัมย์", "พัทลุง", "สกลนคร", "กรุงเทพฯ")
3. **เลขที่คำสั่งซื้อ (order_id) และ เลขพัสดุ (tracking_id):**
   - ดึง Order ID / Shopee Order No. / TikTok Order ID ตัวเลข/ตัวอักษรให้เป๊ะทุกหลัก (ห้ามตัดหรือปัดเลข)
   - ดึงเลข Tracking ID ที่อยู่ใต้บาร์โค้ดด้วย
4. **รุ่นสินค้า ตัวเลือกผ้า และ การแยกโซฟาตัวแอล (product_name, variant_raw, fabric_code, is_lshape, corner):**
   - อ่านชื่อสินค้าเต็ม (product_name) และตัวเลือกสินค้า (variant_raw)
   - จับคู่รหัสผ้ามาตรฐานในตารางด้านบนใส่ใน \`fabric_code\` (หากไม่ตรงในตาราง ให้ใส่ชื่อผ้า/สีตามที่เขียนในลาเบล)
   - ตรวจสอบว่าเป็น **โซฟาตัวแอล (L-Shape / เข้ามุม / แอลซ้าย / แอลขวา)** หรือไม่:
     - ถ้าใช่: ตั้ง \`is_lshape: true\` และระบุ \`corner\` เป็น \`"แอลซ้าย"\` หรือ \`"แอลขวา"\` (ถ้าไม่ระบุซ้าย/ขวาให้ใส่ \`"แอล (รอระบุซ้าย/ขวา)"\`)
     - ถ้าเป็นรุ่นอื่นที่ปนมา เช่น โซฟา 3 ที่นั่ง (BS3), 2 ที่นั่ง (BS2), โซฟากระดุม (LN3), สตูล: ตั้ง \`is_lshape: false\` และระบุชื่อรุ่นสั้นๆ ใน \`corner\` เช่น \`"รุ่นอื่น (BS3)"\`
5. **ช่องทางขาย (platform) และ ขนส่ง (carrier):**
   - \`platform\`: ระบุเป็น \`"TikTok"\`, \`"Shopee"\`, หรือ \`"Lazada"\`
   - \`carrier\`: ระบุสั้นๆ เช่น \`"Best"\`, \`"Flash"\`, \`"J&T"\`, \`"SPX"\`, \`"Kerry"\`
6. **วันที่สั่ง (order_date) และ วันส่งไม่เกิน (ship_by_date):**
   - อ่าน \`SHIP BY DATE\` / \`RTS\` / \`วันจัดส่ง\` / \`PICKUP DATE\` แปลงเป็นรูปแบบ \`YYYY-MM-DD\` (ค.ศ. เช่น \`2026-12-30\`)
   - หากมีวันที่สั่งซื้อ (Order Date / Print Date) ให้ใส่ใน \`order_date\` ถ้าไม่มีให้ใส่ค่าว่าง \`""\`

ตอบกลับเป็น JSON Object เพียงอย่างเดียวตามโครงสร้างนี้ (ห้ามมีข้อความอื่นนอก JSON):
{
  "total_pages_detected": 1,
  "orders": [
    {
      "customer_name": "นางสาวิตรี นะรัยรัมย์",
      "province": "บุรีรัมย์",
      "order_id": "261213QYPEBAKQ",
      "tracking_id": "66857247580875",
      "product_name": "Queencosy โซฟา โซฟามินิมอล โซฟา 3 ที่นั่งท้าวแขน (BS3)",
      "variant_raw": "น้ำตาลเรียบ",
      "fabric_code": "PQ002C-12 หนังน้ำตาล",
      "is_lshape": false,
      "corner": "รุ่นอื่น (BS3)",
      "qty": 1,
      "platform": "Shopee",
      "carrier": "Best",
      "order_date": "",
      "ship_by_date": "2026-12-30",
      "confidence": "HIGH"
    }
  ]
}`;
  }

  function normalizeExtractedOrder(rawOrder, meta = {}, customFabrics) {
    const o = rawOrder || {};
    const customerName = String(o.customer_name || '').trim();
    const province = cleanProvinceName(o.province || '');
    const customerDisplay = formatCustomerWithProvince(customerName, province);
    const orderId = String(o.order_id || '').trim();
    const trackingId = String(o.tracking_id || '').trim();
    const productName = String(o.product_name || '').trim();
    const variantRaw = String(o.variant_raw || '').trim();

    const matchedFabric = matchFabricCode(
      o.fabric_code || variantRaw,
      `${productName} ${variantRaw}`,
      customFabrics
    );

    const lshapeInfo = detectLShapeAndCorner(
      productName,
      variantRaw,
      o.corner,
      o.is_lshape
    );

    const platform = normalizePlatform(o.platform, orderId);
    const carrier = normalizeCarrier(o.carrier, trackingId);
    const orderDateInfo = parseAndFormatThaiShortDate(o.order_date || '');
    const shipDateInfo = parseAndFormatThaiShortDate(o.ship_by_date || '');
    const qty = Math.max(1, parseInt(o.qty, 10) || 1);

    const cleanOrderIdSlug = (orderId || trackingId || `${Date.now()}`).replace(/[^A-Za-z0-9]/g, '').slice(-18);
    const id = meta.id || `ORD-${cleanOrderIdSlug}-${Math.floor(Math.random() * 900 + 100)}`;

    const createdAtIso = meta.created_at || new Date().toISOString();
    const recInfo = getBangkokDateParts(createdAtIso);

    return {
      id,
      status: meta.status || 'PENDING', // PENDING | APPROVED | REJECTED
      worker: meta.worker || '', // งานผลิต (ไท, คูมิส, ไซ, ตูช่วย)
      customer_name: customerName,
      province,
      customer_display: customerDisplay,
      order_id: orderId,
      tracking_id: trackingId,
      product_name: productName,
      variant_raw: variantRaw,
      fabric_code: matchedFabric,
      is_lshape: lshapeInfo.is_lshape,
      corner: lshapeInfo.corner,
      qty,
      platform,
      carrier,
      order_date_iso: orderDateInfo.iso,
      order_date_display: orderDateInfo.shortThai,
      ship_by_iso: shipDateInfo.iso,
      ship_by_display: shipDateInfo.shortThai,
      received_date_iso: meta.received_date_iso || recInfo.dateIso,
      received_date_display: meta.received_date_display || recInfo.dateThai,
      received_time_display: meta.received_time_display || recInfo.timeThai,
      seller: meta.seller || '',
      confidence: o.confidence || 'HIGH',
      source_file: meta.source_file || '',
      source_channel: meta.source_channel || 'LINE_PDF',
      created_at: createdAtIso,
      updated_at: new Date().toISOString()
    };
  }

  async function splitPdfBase64IntoChunks(cleanBase64, pagesPerChunk = 10) {
    try {
      let PDFLibRef = null;
      if (typeof module === 'object' && module.exports) {
        PDFLibRef = require('pdf-lib');
      } else if (typeof window !== 'undefined' && window.PDFLib) {
        PDFLibRef = window.PDFLib;
      }
      if (!PDFLibRef || !PDFLibRef.PDFDocument) {
        return { totalPages: 0, chunks: [{ base64: cleanBase64, label: 'all' }] };
      }

      const rawBytes = typeof Buffer !== 'undefined'
        ? Buffer.from(cleanBase64, 'base64')
        : Uint8Array.from(atob(cleanBase64), c => c.charCodeAt(0));

      const srcDoc = await PDFLibRef.PDFDocument.load(rawBytes, { ignoreEncryption: true });
      const totalPages = srcDoc.getPageCount();
      if (totalPages <= pagesPerChunk) {
        return { totalPages, chunks: [{ base64: cleanBase64, label: `หน้า 1-${totalPages}` }] };
      }

      const chunks = [];
      for (let start = 0; start < totalPages; start += pagesPerChunk) {
        const end = Math.min(totalPages, start + pagesPerChunk);
        const subDoc = await PDFLibRef.PDFDocument.create();
        const indices = [];
        for (let p = start; p < end; p++) indices.push(p);
        const copiedPages = await subDoc.copyPages(srcDoc, indices);
        copiedPages.forEach(pg => subDoc.addPage(pg));
        const subBytes = await subDoc.save();
        const subBase64 = typeof Buffer !== 'undefined'
          ? Buffer.from(subBytes).toString('base64')
          : btoa(Array.from(subBytes, b => String.fromCharCode(b)).join(''));
        chunks.push({
          base64: subBase64,
          label: `หน้า ${start + 1}-${end}`
        });
      }
      return { totalPages, chunks };
    } catch (splitErr) {
      console.warn('PDF chunk split fallback to single file:', splitErr?.message || splitErr);
      return { totalPages: 0, chunks: [{ base64: cleanBase64, label: 'all' }] };
    }
  }

  async function extractSingleChunkWithGemini(cleanBase64, mimeType, apiKey, modelsToTry, promptText) {
    const attemptErrors = [];

    for (const model of modelsToTry) {
      let timer = null;
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const generationConfig = {
          temperature: 0.1,
          responseMimeType: 'application/json',
          maxOutputTokens: 65536
        };
        // Only attach thinkingConfig on non-lite models (gemini-flash-lite-latest rejects thinkingConfig with HTTP 400!)
        if (!model.includes('lite') && (model.includes('latest') || model.includes('2.5') || model.includes('3'))) {
          generationConfig.thinkingConfig = { thinkingBudget: 0 };
        }

        const body = {
          contents: [
            {
              parts: [
                { text: promptText },
                {
                  inline_data: {
                    mime_type: mimeType || 'application/pdf',
                    data: cleanBase64
                  }
                }
              ]
            }
          ],
          generationConfig
        };

        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        if (controller) {
          timer = setTimeout(() => controller.abort(), 35000);
        }

        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller ? controller.signal : undefined
        });

        if (timer) clearTimeout(timer);

        if (!res.ok) {
          const errText = await res.text();
          attemptErrors.push(`${model}: HTTP ${res.status} ${errText.slice(0, 120)}`);
          continue;
        }

        const data = await res.json();
        const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (!textOut) {
          attemptErrors.push(`${model}: ตอบกลับค่าว่าง`);
          continue;
        }

        const cleanedJson = textOut.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        let parsed;
        try {
          parsed = JSON.parse(cleanedJson);
        } catch (parseErr) {
          const lastObjEnd = cleanedJson.lastIndexOf('}');
          if (lastObjEnd > 20 && cleanedJson.includes('"orders"')) {
            const repaired = cleanedJson.slice(0, lastObjEnd + 1) + ']}';
            parsed = JSON.parse(repaired);
          } else {
            throw parseErr;
          }
        }
        const rawOrders = Array.isArray(parsed)
          ? parsed
          : (Array.isArray(parsed.orders) ? parsed.orders : []);

        return { model, rawOrders, pagesDetected: parsed.total_pages_detected || 1 };
      } catch (err) {
        if (timer) clearTimeout(timer);
        const msg = err.name === 'AbortError'
          ? `${model}: เกินเวลา 35 วินาที`
          : `${model}: ${err.message || err}`;
        attemptErrors.push(msg);
      }
    }

    throw new Error(attemptErrors.join(' | ') || 'AI อ่านไฟล์ PDF ไม่สำเร็จ');
  }

  async function extractOrdersFromPdfWithGemini(base64Data, mimeType, apiKey, preferredModel, customFabrics) {
    if (!apiKey) {
      throw new Error('ไม่พบ Gemini API Key');
    }

    const cleanBase64 = String(base64Data || '').includes(',')
      ? String(base64Data).split(',')[1]
      : String(base64Data || '');

    const modelsToTry = Array.from(new Set([
      preferredModel || DEFAULT_GEMINI_MODEL,
      'gemini-flash-latest',
      'gemini-flash-lite-latest'
    ].filter(Boolean)));

    const promptText = buildPdfLabelPrompt(customFabrics);
    const isPdf = !mimeType || String(mimeType).toLowerCase().includes('pdf');

    // Automatically split large multi-page PDFs (>10 pages) into 10-page chunks processed in parallel!
    const { totalPages, chunks } = isPdf
      ? await splitPdfBase64IntoChunks(cleanBase64, 10)
      : { totalPages: 1, chunks: [{ base64: cleanBase64, label: 'รูปภาพ' }] };

    const allRawOrders = [];
    const chunkErrors = [];
    let usedModel = modelsToTry[0];

    // Run chunks in parallel batches of up to 4 to stay blazing fast (~7-12s for 40 pages!)
    const CONCURRENCY = 4;
    for (let i = 0; i < chunks.length; i += CONCURRENCY) {
      const batch = chunks.slice(i, i + CONCURRENCY);
      const settled = await Promise.allSettled(
        batch.map(ch =>
          extractSingleChunkWithGemini(ch.base64, mimeType, apiKey, modelsToTry, promptText)
            .then(res => ({ label: ch.label, res }))
            .catch(err => Promise.reject({ label: ch.label, err }))
        )
      );
      for (const s of settled) {
        if (s.status === 'fulfilled') {
          usedModel = s.value.res.model || usedModel;
          allRawOrders.push(...(s.value.res.rawOrders || []));
        } else {
          const lbl = s.reason?.label || '';
          const em = s.reason?.err?.message || String(s.reason?.err || s.reason);
          chunkErrors.push(`${lbl}: ${em}`);
        }
      }
    }

    if (allRawOrders.length === 0 && chunkErrors.length > 0) {
      throw new Error(chunkErrors.join(' || '));
    }

    // Deduplicate same order_id + variant across pages/chunks (e.g. label page + packing list page)
    const deduped = [];
    const seenKeys = new Set();
    for (const item of allRawOrders) {
      const norm = normalizeExtractedOrder(item, {}, customFabrics);
      const key = norm.order_id
        ? `${norm.order_id}_${norm.variant_raw}_${norm.corner}`.toLowerCase()
        : `${norm.customer_display}_${norm.fabric_code}_${deduped.length}`.toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        deduped.push(norm);
      }
    }

    return {
      model: usedModel,
      total_pages_detected: totalPages || deduped.length || 1,
      chunks_count: chunks.length,
      chunk_warnings: chunkErrors,
      orders: deduped
    };
  }

  // ===========================================================================
  // 4. SUPABASE CLOUD SYNC (production_batches table, dedicated QC_LSHAPE_* keys)
  // ===========================================================================

  async function supabaseRequest(path, options = {}, customUrl, customKey) {
    const sUrl = customUrl || DEFAULT_SUPABASE_URL;
    const sKey = customKey || DEFAULT_SUPABASE_KEY;
    const headers = Object.assign({
      'apikey': sKey,
      'Authorization': `Bearer ${sKey}`,
      'Content-Type': 'application/json'
    }, options.headers || {});

    return await fetch(`${sUrl}/rest/v1/${path}`, Object.assign({}, options, { headers }));
  }

  async function fetchCloudConfig(customUrl, customKey) {
    try {
      const res = await supabaseRequest(
        'production_batches?batch_id=in.(QC_LSHAPE_CONFIG_V1,QC_BUDGET_CONFIG_V1,QC_PAYROLL_CONFIG_V1)&select=batch_id,items_json',
        { method: 'GET' },
        customUrl,
        customKey
      );
      if (!res.ok) return {};
      const rows = await res.json();
      if (!Array.isArray(rows)) return {};

      let lshapeCfg = {};
      let budgetCfg = {};
      let payrollCfg = {};
      for (const r of rows) {
        const data = typeof r.items_json === 'string' ? JSON.parse(r.items_json) : (r.items_json || {});
        if (r.batch_id === 'QC_LSHAPE_CONFIG_V1') lshapeCfg = data;
        if (r.batch_id === 'QC_BUDGET_CONFIG_V1') budgetCfg = data;
        if (r.batch_id === 'QC_PAYROLL_CONFIG_V1') payrollCfg = data;
      }

      return {
        geminiApiKey: lshapeCfg.geminiApiKey || budgetCfg.geminiApiKey || payrollCfg.geminiApiKey || '',
        geminiModel: lshapeCfg.geminiModel || budgetCfg.geminiModel || payrollCfg.geminiModel || DEFAULT_GEMINI_MODEL,
        lineChannelId: lshapeCfg.lineChannelId || budgetCfg.lineChannelId || '2012237600',
        lineChannelSecret: lshapeCfg.lineChannelSecret || budgetCfg.lineChannelSecret || '2964f7649d6233a5460a866f21f5b64b',
        lineChannelAccessToken: lshapeCfg.lineChannelAccessToken || budgetCfg.lineChannelAccessToken || '',
        lineTokenIssuedAt: lshapeCfg.lineTokenIssuedAt || budgetCfg.lineTokenIssuedAt || '',
        workers: Array.isArray(lshapeCfg.workers) && lshapeCfg.workers.length > 0 ? lshapeCfg.workers : DEFAULT_WORKERS,
        fabricCodes: Array.isArray(lshapeCfg.fabricCodes) && lshapeCfg.fabricCodes.length > 0 ? lshapeCfg.fabricCodes : DEFAULT_FABRIC_CODES,
        planTitle: lshapeCfg.planTitle || ''
      };
    } catch (e) {
      console.warn('fetchCloudConfig error:', e);
      return {
        workers: DEFAULT_WORKERS,
        fabricCodes: DEFAULT_FABRIC_CODES
      };
    }
  }

  async function saveCloudConfig(configPatch, customUrl, customKey) {
    try {
      const existing = await fetchCloudConfig(customUrl, customKey);
      const merged = Object.assign({}, existing, configPatch, { updatedAt: new Date().toISOString() });
      const payload = {
        batch_id: 'QC_LSHAPE_CONFIG_V1',
        batch_name: 'QueenCosy L-Shape Production Planner Config',
        source: 'QC_LSHAPE_CONFIG',
        status: 'COMPLETED',
        total_skus: (merged.fabricCodes || []).length,
        total_units: (merged.workers || []).length,
        total_material_cost: 0,
        items_json: merged,
        updated_at: new Date().toISOString()
      };
      const res = await supabaseRequest(
        'production_batches?on_conflict=batch_id',
        {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(payload)
        },
        customUrl,
        customKey
      );
      return res.ok;
    } catch (e) {
      console.warn('saveCloudConfig error:', e);
      return false;
    }
  }

  function mapToDbBatchStatus(appStatus) {
    // production_batches_status_check only allows PENDING / COMPLETED
    return appStatus === 'PENDING' ? 'PENDING' : 'COMPLETED';
  }

  async function saveOrderToCloud(orderObj, customUrl, customKey) {
    if (!orderObj || !orderObj.id) return false;
    try {
      const payload = {
        batch_id: `QC_LSHAPE_ORD_${orderObj.id}`,
        batch_name: `${orderObj.customer_display || 'ลูกค้า'} | ${orderObj.fabric_code || ''} (${orderObj.corner || ''})`,
        source: 'QC_LSHAPE_ORDER',
        status: mapToDbBatchStatus(orderObj.status || 'PENDING'),
        total_skus: 1,
        total_units: Number(orderObj.qty) || 1,
        total_material_cost: 0,
        items_json: Object.assign({}, orderObj, { updated_at: orderObj.updated_at || new Date().toISOString() }),
        imported_by: orderObj.source_channel || 'LINE_PDF',
        notes: orderObj.order_id || '',
        updated_at: new Date().toISOString()
      };
      const res = await supabaseRequest(
        'production_batches?on_conflict=batch_id',
        {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(payload)
        },
        customUrl,
        customKey
      );
      if (!res.ok) {
        console.error('saveOrderToCloud HTTP error:', res.status, await res.text());
      }
      return res.ok;
    } catch (e) {
      console.warn('saveOrderToCloud error:', e);
      return false;
    }
  }

  async function saveOrdersBatchToCloud(ordersArr, customUrl, customKey) {
    if (!Array.isArray(ordersArr) || ordersArr.length === 0) return true;
    try {
      const nowIso = new Date().toISOString();
      const payloads = ordersArr.filter(o => o && o.id).map(orderObj => ({
        batch_id: `QC_LSHAPE_ORD_${orderObj.id}`,
        batch_name: `${orderObj.customer_display || 'ลูกค้า'} | ${orderObj.fabric_code || ''} (${orderObj.corner || ''})`,
        source: 'QC_LSHAPE_ORDER',
        status: mapToDbBatchStatus(orderObj.status || 'PENDING'),
        total_skus: 1,
        total_units: Number(orderObj.qty) || 1,
        total_material_cost: 0,
        items_json: Object.assign({}, orderObj, { updated_at: orderObj.updated_at || nowIso }),
        imported_by: orderObj.source_channel || 'LINE_PDF',
        notes: orderObj.order_id || '',
        updated_at: nowIso
      }));

      const res = await supabaseRequest(
        'production_batches?on_conflict=batch_id',
        {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify(payloads)
        },
        customUrl,
        customKey
      );
      if (!res.ok) {
        console.error('saveOrdersBatchToCloud HTTP error:', res.status, await res.text());
      }
      return res.ok;
    } catch (e) {
      console.warn('saveOrdersBatchToCloud error:', e);
      return false;
    }
  }

  async function fetchOrdersFromCloud(customUrl, customKey) {
    try {
      const res = await supabaseRequest(
        'production_batches?source=eq.QC_LSHAPE_ORDER&select=batch_id,status,items_json,updated_at,created_at&order=created_at.desc&limit=500',
        { method: 'GET' },
        customUrl,
        customKey
      );
      if (!res.ok) return [];
      const rows = await res.json();
      if (!Array.isArray(rows)) return [];
      return rows
        .map(r => (typeof r.items_json === 'string' ? JSON.parse(r.items_json) : r.items_json))
        .filter(o => o && o.id);
    } catch (e) {
      console.warn('fetchOrdersFromCloud error:', e);
      return [];
    }
  }

  async function deleteOrderFromCloud(orderId, customUrl, customKey) {
    if (!orderId) return false;
    try {
      const res = await supabaseRequest(
        `production_batches?batch_id=eq.${encodeURIComponent('QC_LSHAPE_ORD_' + orderId)}`,
        { method: 'DELETE' },
        customUrl,
        customKey
      );
      return res.ok;
    } catch (e) {
      console.warn('deleteOrderFromCloud error:', e);
      return false;
    }
  }

  return {
    DEFAULT_SUPABASE_URL,
    DEFAULT_SUPABASE_KEY,
    DEFAULT_GEMINI_MODEL,
    DEFAULT_FABRIC_CODES,
    DEFAULT_WORKERS,
    getBangkokDateParts,
    getDefaultPlanTitle,
    parseAndFormatThaiShortDate,
    cleanProvinceName,
    formatCustomerWithProvince,
    normalizePlatform,
    normalizeCarrier,
    matchFabricCode,
    detectLShapeAndCorner,
    buildPdfLabelPrompt,
    normalizeExtractedOrder,
    extractOrdersFromPdfWithGemini,
    fetchCloudConfig,
    saveCloudConfig,
    saveOrderToCloud,
    saveOrdersBatchToCloud,
    fetchOrdersFromCloud,
    deleteOrderFromCloud
  };
});
