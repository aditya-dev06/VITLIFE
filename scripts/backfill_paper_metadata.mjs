import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';
import {
  detectPaperMimeType,
  hasRealCredential,
  normalizeCourseCode,
  normalizeExamType,
  parseAcademicYear,
  inferDepartment,
  inferSemester
} from '../server/pyqSyncUtils.js';

// Load env files without overwriting real vars with [SENSITIVE] placeholders
for (const envName of ['.env.local', '.env']) {
  const envPath = path.join(process.cwd(), envName);
  if (!fs.existsSync(envPath)) continue;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) continue;
    const key = m[1];
    const val = m[2].trim().replace(/^['"]|['"]$/g, '').trim();
    if (hasRealCredential(val) && !hasRealCredential(process.env[key])) {
      process.env[key] = val;
    }
  }
}

const MONGODB_URI = process.env.MONGODB_URI;
const API_KEY = process.env.GEMINI_API_KEY || process.env.Gemini_API_Key || process.env.GOOGLE_AI_KEY;

if (!hasRealCredential(MONGODB_URI) || !hasRealCredential(API_KEY)) {
  console.error('Missing MONGODB_URI or GEMINI_API_KEY.');
  process.exit(1);
}

const args = process.argv.slice(2);
const limitArg = args.find((a) => a.startsWith('--limit='));
const concArg = args.find((a) => a.startsWith('--concurrency='));
const titlesOnly = args.includes('--titles-only');
const MAX_PAPERS = limitArg ? parseInt(limitArg.split('=')[1], 10) : Infinity;
const CONCURRENCY = concArg ? Math.max(1, Math.min(8, parseInt(concArg.split('=')[1], 10))) : 3;

const MAX_BYTES = 12 * 1024 * 1024;
const OCR_PROMPT = `You are a precise university exam document text extraction engine. Extract ALL visible text from this image/document header and body.
Return ONLY a raw valid JSON object (no markdown formatting, no backticks) with these exact fields:
{
  "courseCode": "The subject/course code if visible (e.g. MAT2005, CSE2001, BCSE204L), or 'UNKNOWN' if not found",
  "courseTitle": "The full course/subject title if visible, or 'Unknown' if not found",
  "examType": "CAT-1 if header states CAT-1 / CAT 1 / Continuous Assessment Test 1. CAT-2 if header states CAT-2 / CAT 2 / Continuous Assessment Test 2. MTE if header states Mid Term / MTE. TEE if header states Term End / TEE. Otherwise 'UNKNOWN'",
  "year": "Academic year if visible (e.g. 2025-26, 2024-25), or 'UNKNOWN'",
  "month": "Month if visible (e.g. Jul, Nov, Dec, May), or null",
  "semester": "Semester number 1-8 if visible, or 0",
  "fullText": "Complete verbatim text extracted from the document, preserving structure"
}
Extract ONLY what is actually visible in the document. Do NOT invent or guess information that is not present.`;

const STRUCTURED_FALLBACK_PROMPT = `Read this university exam paper and list its metadata and every question concisely as numbered study items (preserve exact formulas, numbers, equations, and mark weights; summarize phrasing cleanly in your own words).
Return ONLY a raw valid JSON object:
{
  "courseCode": "course code or 'UNKNOWN'",
  "courseTitle": "course title or 'Unknown'",
  "examType": "CAT-1, CAT-2, MTE, TEE, or 'UNKNOWN'",
  "year": "academic year like 2025-26 or 'UNKNOWN'",
  "month": "month or null",
  "semester": 0,
  "fullText": "Numbered list of exam questions with marks, formulas, and subparts"
}`;

async function callGeminiOcr(base64, mimeType, promptText = OCR_PROMPT, allowRecitationRetry = true) {
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
  const payload = {
    contents: [{
      parts: [
        { inlineData: { mimeType, data: base64 } },
        { text: promptText }
      ]
    }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: allowRecitationRetry ? 0.05 : 0.2,
      maxOutputTokens: 4096,
      thinkingConfig: { thinkingBudget: 0 }
    }
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': API_KEY
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(35000)
    });

    if (res.status === 429 || res.status >= 500) {
      const retryAfter = parseInt(res.headers.get('retry-after') || '0', 10);
      const waitMs = retryAfter > 0 ? retryAfter * 1000 : (res.status === 429 ? 8000 * (attempt + 1) : 2000 * (attempt + 1));
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gemini HTTP ${res.status}: ${errBody.slice(0, 180)}`);
    }

    const data = await res.json();
    const finishReason = data?.candidates?.[0]?.finishReason;
    let jsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    jsonText = jsonText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    if (!jsonText) {
      if (allowRecitationRetry && finishReason === 'RECITATION') {
        return callGeminiOcr(base64, mimeType, STRUCTURED_FALLBACK_PROMPT, false);
      }
      throw new Error(`Empty OCR output (finishReason=${finishReason || 'none'})`);
    }

    try {
      return JSON.parse(jsonText);
    } catch {
      const m = jsonText.match(/\{[\s\S]*\}/);
      if (m) {
        try { return JSON.parse(m[0]); } catch { /* fall through */ }
      }
      const grab = (key) => {
        const hit = jsonText.match(new RegExp(`"${key}"\\s*:\\s*"([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"`));
        return hit ? hit[1].replace(/\\n/g, '\n').replace(/\\"/g, '"') : '';
      };
      const recoveredCode = grab('courseCode');
      const recoveredText = grab('fullText');
      if (recoveredCode || recoveredText) {
        return {
          courseCode: recoveredCode || 'UNKNOWN',
          courseTitle: grab('courseTitle') || 'Unknown',
          examType: grab('examType') || 'UNKNOWN',
          year: grab('year') || 'UNKNOWN',
          month: grab('month') || null,
          semester: 0,
          fullText: recoveredText
        };
      }
      throw new Error('Malformed JSON from Gemini');
    }
  }
  throw new Error('Exceeded retries on Gemini rate limit/server error');
}

async function main() {
  const client = new MongoClient(MONGODB_URI);
  await client.connect();
  const db = client.db();
  const col = db.collection('papers');

  const allPapers = await col.find({}).toArray();
  const titleByCode = new Map();
  for (const p of allPapers) {
    const code = normalizeCourseCode(p.courseCode);
    const title = typeof p.courseTitle === 'string' ? p.courseTitle.trim() : '';
    if (code && title && !/^unknown$/i.test(title) && title !== code && !titleByCode.has(code)) {
      titleByCode.set(code, title);
    }
  }

  // Pass 1: instantly heal missing/Unknown courseTitle from sibling papers with same courseCode
  let titlesFixed = 0;
  for (const p of allPapers) {
    const title = typeof p.courseTitle === 'string' ? p.courseTitle.trim() : '';
    if (!title || /^unknown$/i.test(title)) {
      const code = normalizeCourseCode(p.courseCode);
      const sibling = titleByCode.get(code);
      if (sibling) {
        await col.updateOne({ _id: p._id }, { $set: { courseTitle: sibling } });
        p.courseTitle = sibling;
        titlesFixed++;
      }
    }
  }
  console.log(`[Backfill] Titles healed from sibling papers: ${titlesFixed}`);

  if (titlesOnly) {
    await client.close();
    return;
  }

  // Pass 2: OCR backfill for papers missing fullText (< 40 chars) or still missing courseTitle
  const targets = allPapers.filter((p) => {
    const ft = typeof p.fullText === 'string' ? p.fullText.trim() : '';
    const title = typeof p.courseTitle === 'string' ? p.courseTitle.trim() : '';
    const u = Array.isArray(p.url) ? p.url[0] : p.url;
    return (ft.length < 40 || !title || /^unknown$/i.test(title)) && typeof u === 'string' && /^https?:\/\//i.test(u);
  }).slice(0, MAX_PAPERS);

  console.log(`[Backfill] Papers queued for OCR metadata extraction: ${targets.length} (concurrency=${CONCURRENCY})`);

  let idx = 0;
  let updated = 0;
  let failed = 0;
  let skipped = 0;

  async function worker() {
    while (true) {
      const i = idx++;
      if (i >= targets.length) break;
      const paper = targets[i];
      const url = Array.isArray(paper.url) ? paper.url[0] : String(paper.url).trim();
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) {
          skipped++;
          console.warn(`[${i + 1}/${targets.length}] Fetch HTTP ${res.status} for ${paper.courseCode} (${paper._id})`);
          continue;
        }
        const ab = await res.arrayBuffer();
        if (ab.byteLength > MAX_BYTES) {
          skipped++;
          console.warn(`[${i + 1}/${targets.length}] Skipped >5MB (${(ab.byteLength / 1024 / 1024).toFixed(1)} MB) ${paper._id}`);
          continue;
        }
        const mimeType = detectPaperMimeType(url, res.headers.get('content-type'));
        const ocr = await callGeminiOcr(Buffer.from(ab).toString('base64'), mimeType);

        const patch = {};
        if (ocr.fullText && ocr.fullText.trim().length >= 20) {
          patch.fullText = ocr.fullText.trim();
        }
        const curTitle = typeof paper.courseTitle === 'string' ? paper.courseTitle.trim() : '';
        if ((!curTitle || /^unknown$/i.test(curTitle)) && ocr.courseTitle && !/^unknown$/i.test(ocr.courseTitle.trim())) {
          patch.courseTitle = ocr.courseTitle.trim();
        }
        if (!paper.month && ocr.month) {
          patch.month = String(ocr.month).trim();
        }
        if (!paper.department) {
          patch.department = inferDepartment(paper.courseCode);
        }
        if (!paper.semester) {
          patch.semester = parseInt(ocr.semester, 10) || inferSemester(paper.courseCode);
        }
        if ((!paper.examType || paper.examType === 'UNKNOWN') && ocr.examType && ocr.examType !== 'UNKNOWN') {
          patch.examType = normalizeExamType(ocr.examType);
        }
        if ((!paper.year || paper.year === 'UNKNOWN') && ocr.year && ocr.year !== 'UNKNOWN') {
          patch.year = parseAcademicYear(ocr.year, paper.year || '2025-26');
        }

        if (Object.keys(patch).length > 0) {
          await col.updateOne({ _id: paper._id }, { $set: patch });
          updated++;
        } else {
          skipped++;
          console.warn(`[${i + 1}/${targets.length}] Skipped (no usable fields) ${paper.courseCode} (${paper._id}), fullTextLen=${(ocr.fullText || '').length}`);
        }

        if ((updated + failed + skipped) % 10 === 0 || i + 1 === targets.length) {
          console.log(`[Backfill] Progress ${updated + failed + skipped}/${targets.length} | updated=${updated} failed=${failed} skipped=${skipped}`);
        }
        await new Promise((r) => setTimeout(r, 800));
      } catch (err) {
        failed++;
        console.warn(`[${i + 1}/${targets.length}] Failed ${paper.courseCode} (${paper._id}): ${err.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(`[Backfill] DONE | titlesFixed=${titlesFixed} updated=${updated} failed=${failed} skipped=${skipped}`);
  await client.close();
}

main().catch((err) => {
  console.error('[Backfill] Fatal:', err);
  process.exit(1);
});
