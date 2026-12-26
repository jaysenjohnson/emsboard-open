// Turns a checklist file or pasted text into rows of { section, name }. Nothing here talks to the server.
// Sections are VEHICLE, EQUIPMENT and SUPPLY. Anything that is not clearly one of them is flagged so the person can fix it in the preview.
const SECTION_WORDS = [
  ['VEHICLE', ['vehicle', 'vehicles', 'apparatus', 'rig', 'truck', 'ambulance', 'unit', 'chassis', 'mechanical', 'vehicle check', 'vehicle inspection', 'rig check']],
  ['EQUIPMENT', ['equipment', 'gear', 'device', 'devices', 'tools', 'tool', 'medical equipment', 'equipment check']],
  ['SUPPLY', ['supply', 'supplies', 'inventory', 'consumables', 'medical supplies', 'stock', 'medications', 'medication', 'meds', 'supply check']],
];
const norm = (v) => String(v ?? '').toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function sectionOf(word) {
  const w = norm(word); if (!w) return null;
  for (const [code, list] of SECTION_WORDS) if (list.includes(w)) return code;
  return null;
}
const BULLET = /^\s*(?:[-*•·▪◦■□☐☑✓✔➤>]+|\[[ xX]?\]|\(\s*\)|\d{1,3}[.)])\s*/;
export function cleanName(raw) {
  let s = String(raw ?? '').replace(/\u00a0/g, ' ');
  for (let i = 0; i < 3 && BULLET.test(s); i++) s = s.replace(BULLET, '');
  s = s.replace(/_{2,}.*$/, '').replace(/[\s:;,.]+$/, '').replace(/\s+/g, ' ').trim();
  return s;
}
function makeRow(name, section, guess) {
  let note = '';
  if (name.length > 60) { name = name.slice(0, 60).trim(); note = 'Shortened to 60 characters'; }
  return { section, name, guess: !!guess, note };
}

// Pasted text or a Word/PDF document: one item per line, a line that is just "Vehicle", "Equipment" or "Supplies" starts a section.
export function parseText(text, fallback = 'VEHICLE') {
  const lines = String(text || '').split(/\r?\n/);
  if (lines.some((l) => l.includes('\t'))) return parseTable(lines.map((l) => l.split('\t')), fallback);
  const out = []; let cur = fallback, seenHeading = false, first = true;
  for (const line of lines) {
    const name = cleanName(line); if (name.length < 2) continue;
    const wasFirst = first; first = false;
    // The first line of a form is usually its title ("Daily Ambulance Check"), not an item.
    if (wasFirst && !BULLET.test(line) && /\b(check ?list|checklist|inspection|check|form|report|log|daily)\b/i.test(name) && name.split(' ').length >= 2) continue;
    if (name.length <= 30 && sectionOf(name)) { cur = sectionOf(name); seenHeading = true; continue; }
    out.push(makeRow(name, cur, !seenHeading));
  }
  return dedupe(out);
}

// Rows from a spreadsheet or CSV. Understands a header row (Section/Category and Item/Name), or section in the first column, or just a single column of items.
export function parseTable(rowsIn, fallback = 'VEHICLE') {
  const rows = rowsIn.map((r) => r.map((c) => String(c ?? '').trim())).filter((r) => r.some(Boolean));
  let hdr = -1, sc = -1, ic = -1;
  for (let i = 0; i < Math.min(rows.length, 5) && hdr < 0; i++) {
    const l = rows[i].map((c) => c.toLowerCase());
    const n = l.findIndex((c) => /^(item|items|name|description|check|task|checklist item|checklist)$/.test(c));
    if (n >= 0) { hdr = i; ic = n; sc = l.findIndex((c) => /^(section|category|group|area|type)$/.test(c)); }
  }
  const data = hdr >= 0 ? rows.slice(hdr + 1) : rows;
  if (hdr < 0) {
    const two = data.filter((r) => r.filter(Boolean).length >= 2), rec = two.filter((r) => sectionOf(r[0]));
    if (two.length && two.length >= data.length * 0.6 && rec.length >= two.length * 0.6) { sc = 0; ic = 1; }
    else ic = Math.max(0, (data.find((r) => r.some(Boolean)) || []).findIndex(Boolean));
  }
  const out = []; let cur = fallback, seenHeading = false;
  for (const r of data) {
    if (sc >= 0) {
      const name = cleanName(r[ic]); if (name.length < 2) continue;
      const sec = sectionOf(r[sc]); out.push(makeRow(name, sec || cur, !sec));
    } else {
      const name = cleanName(r[ic]); if (name.length < 2) continue;
      if (name.length <= 30 && sectionOf(name) && r.filter(Boolean).length === 1) { cur = sectionOf(name); seenHeading = true; continue; }
      out.push(makeRow(name, cur, !seenHeading));
    }
  }
  return dedupe(out);
}
function dedupe(rows) {
  const seen = new Set(); return rows.filter((r) => { const k = r.section + '|' + r.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

export function parseCsv(text) {
  const first = String(text).split(/\r?\n/, 1)[0] || '';
  const d = [',', ';', '\t'].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false; const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function pdfText(file) {
  const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines = [];
  for (let p = 1; p <= Math.min(doc.numPages, 30); p++) {
    const tc = await (await doc.getPage(p)).getTextContent(); const byY = [];
    for (const it of tc.items) { if (!it.str || !it.str.trim()) continue; const y = Math.round(it.transform[5] / 3); let l = byY.find((b) => b.y === y); if (!l) { l = { y, parts: [] }; byY.push(l); } l.parts.push({ x: it.transform[4], s: it.str }); }
    byY.sort((a, b) => b.y - a.y).forEach((l) => lines.push(l.parts.sort((a, b) => a.x - b.x).map((x) => x.s).join(' ')));
  }
  return lines.join('\n');
}

export const ACCEPT = '.xlsx,.csv,.tsv,.txt,.docx,.pdf';
export async function readChecklistFile(file, fallback = 'VEHICLE') {
  const n = (file.name || '').toLowerCase();
  if (file.size > 10 * 1024 * 1024) throw new Error('That file is too large. Use a file under 10 MB.');
  let rows;
  if (/\.(csv|tsv)$/.test(n)) rows = parseTable(parseCsv(await file.text()), fallback);
  else if (/\.(txt|md)$/.test(n)) rows = parseText(await file.text(), fallback);
  else if (n.endsWith('.xlsx')) { const { readSheet } = await import('read-excel-file/universal-single-thread'); rows = parseTable(await readSheet(file), fallback); }
  else if (n.endsWith('.docx')) { const mammoth = (await import('mammoth/mammoth.browser.js')).default || (await import('mammoth/mammoth.browser.js')); const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() }); rows = parseText(r.value, fallback); }
  else if (n.endsWith('.pdf')) {
    const t = await pdfText(file); if (!t.trim()) throw new Error('This PDF has no readable text (it may be a scan). Paste the items instead, or use a text-based file.');
    rows = parseText(t, fallback);
  } else if (/\.(xls|doc)$/.test(n)) throw new Error('Old .xls and .doc files are not supported. Save as .xlsx or .docx, or paste the text.');
  else throw new Error('Use an .xlsx, .csv, .docx, .pdf or .txt file, or paste the list.');
  if (!rows.length) throw new Error('No checklist items were found in that file.');
  return rows;
}
export const SAMPLE_CSV = 'Section,Item\nVehicle,Lights and signals\nVehicle,Brakes\nEquipment,Monitor / Defib\nEquipment,Stretcher / Cot\nSupplies,Gloves\nSupplies,Gauze 4x4\n';
