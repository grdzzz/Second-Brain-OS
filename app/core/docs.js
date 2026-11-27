// Document ingestion + reuse service (shared by Library, Summarizer, Exams, Assistants).
// Files are processed once: extracted text is stored (synced store), the original
// file is cached in this browser's IndexedDB, duplicates are detected by SHA-256.
// Heavy parsers (pdf.js, mammoth) load lazily from cdnjs only when needed.
import { store } from './store.js';
import { ask, status as aiStatus, SAFETY } from './ai.js';
import { sha256, countWords, loadScript, uid, now } from './util.js';

const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const MAMMOTH = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
export const ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.csv,image/png,image/jpeg,image/webp,image/gif';
export const MAX_FILE = 40 * 1048576;

const docs = () => store.col('docs');

export function kindOf(file) {
  const n = file.name.toLowerCase();
  if (file.type === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (n.endsWith('.docx')) return 'docx';
  if (file.type.startsWith('image/')) return 'image';
  if (/\.(txt|md|markdown|csv)$/.test(n) || file.type.startsWith('text/')) return 'text';
  return null;
}

async function pdfjs() {
  await loadScript(PDFJS + 'pdf.min.js');
  await loadScript(PDFJS + 'pdf.worker.min.js'); // main-thread "fake worker": cross-origin workers are blocked
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  return lib;
}

async function extractPdf(buf, onProgress) {
  const lib = await pdfjs();
  const pdf = await lib.getDocument({ data: buf, isEvalSupported: false }).promise;
  const parts = [];
  let chars = 0;
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    let last = null, line = '';
    const out = [];
    for (const it of tc.items) {
      const y = Math.round(it.transform?.[5] ?? 0);
      if (last !== null && Math.abs(y - last) > 2) { out.push(line); line = ''; }
      line += it.str + (it.hasEOL ? '\n' : '');
      last = y;
    }
    out.push(line);
    const text = out.join('\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    chars += text.length;
    parts.push(`[p.${p}]\n${text}`);
    onProgress?.(p / pdf.numPages);
  }
  return { text: parts.join('\n\n'), pages: pdf.numPages, scanned: chars / Math.max(1, pdf.numPages) < 60, pdf };
}

// Render PDF pages to JPEG blobs (for OCR of scanned PDFs).
export async function pdfPagesToImages(buf, maxPages = 20) {
  const lib = await pdfjs();
  const pdf = await lib.getDocument({ data: buf, isEvalSupported: false }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(pdf.numPages, maxPages); p++) {
    const page = await pdf.getPage(p);
    const v = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1400 / v.width);
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    out.push(await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)));
  }
  return out;
}

export async function compressImage(file, max = 1600, q = 0.85) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
  const t = Math.min(1, 240 / Math.max(c.width, c.height));
  const tc = document.createElement('canvas');
  tc.width = Math.round(c.width * t); tc.height = Math.round(c.height * t);
  tc.getContext('2d').drawImage(c, 0, 0, tc.width, tc.height);
  return { blob, thumb: tc.toDataURL('image/jpeg', 0.6) };
}

/** Add files to the library. Returns [{doc, duplicate}] */
export async function addFiles(files, { subjectId = null, folderId = null, onStatus } = {}) {
  await store.load('docs');
  const results = [];
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind) { results.push({ error: `${file.name}: formato no admitido` }); continue; }
    if (file.size > MAX_FILE) { results.push({ error: `${file.name}: supera 40 MB` }); continue; }
    try {
      onStatus?.(`Procesando ${file.name}…`);
      const buf = await file.arrayBuffer();
      const hash = await sha256(buf);
      const dup = docs().all().find((d) => d.hash === hash);
      if (dup) { results.push({ doc: dup, duplicate: true }); continue; }
      const id = uid('d');
      let text = '', pages = 1, status = 'ready', thumb = null, blob = file;
      if (kind === 'text') text = new TextDecoder().decode(buf);
      else if (kind === 'docx') {
        await loadScript(MAMMOTH);
        text = (await window.mammoth.extractRawText({ arrayBuffer: buf })).value;
      } else if (kind === 'pdf') {
        const r = await extractPdf(buf, (p) => onStatus?.(`Leyendo ${file.name} (${Math.round(p * 100)} %)…`));
        text = r.scanned ? '' : r.text; pages = r.pages;
        if (r.scanned) status = 'needs_ocr';
      } else if (kind === 'image') {
        const c = await compressImage(file);
        blob = c.blob; thumb = c.thumb; status = 'needs_ocr';
      }
      text = text.replace(/\u0000/g, '').trim();
      const blobKey = 'f_' + id;
      await store.putBlob(blobKey, blob);
      if (text) await store.setText(id, text); // text first: the doc only appears once it is usable
      const doc = docs().put({
        id, name: file.name, kind, size: file.size, hash, pages, status, thumb, blobKey,
        chars: text.length, words: countWords(text), subjectId, folderId, tags: [], fav: false, lastUsedAt: now(),
      });
      results.push({ doc });
    } catch (e) {
      console.error(e);
      results.push({ error: `${file.name}: ${e.message || 'no se pudo leer'}` });
    }
  }
  return results;
}

export function addPastedText(text, name = 'Texto pegado', extra = {}) {
  const id = uid('d');
  const t = String(text).trim();
  return store.setText(id, t).then(() => docs().put({ id, name, kind: 'paste', size: t.length, hash: null, pages: 1, status: 'ready', chars: t.length, words: countWords(t), tags: [], fav: false, lastUsedAt: now(), ...extra }));
}

/**
 * Transcribe images / scanned PDFs with Claude (vision), once. Result is stored
 * as the document text so it is reused forever after.
 */
export async function ocrDoc(doc, { signal, onText } = {}) {
  const st = aiStatus();
  if (!st.images) throw { code: 'images_unavailable', message: 'no images' };
  const blob = await store.getBlob(doc.blobKey);
  if (!blob) throw { code: 'missing_blob', message: 'El archivo original solo está en el navegador donde lo subiste. Vuelve a subirlo aquí para transcribirlo.' };
  let images = doc.kind === 'pdf' ? await pdfPagesToImages(await blob.arrayBuffer(), 40) : [blob];
  const per = Math.max(1, st.images.maxCount || 5);
  let full = '';
  for (let i = 0; i < images.length; i += per) {
    const batch = images.slice(i, i + per);
    const prompt = `Transcribe fielmente el texto de ${batch.length === 1 ? 'esta imagen de apuntes' : `estas ${batch.length} imágenes de apuntes (en orden)`}, incluida la letra manuscrita.
Reglas:
- Empieza cada imagen con una línea "[p.N]" (N = ${i + 1}…${i + batch.length}).
- Conserva títulos, listas, fórmulas (en texto plano, p. ej. x^2, sqrt(), ∑), tablas (Markdown) y flechas (→).
- Describe esquemas o dibujos en una línea: [esquema: descripción breve].
- Marca palabras ilegibles como [?]. No inventes ni completes contenido.
- Responde solo con la transcripción.
${SAFETY}`;
    const prev = full;
    const { text } = await ask(prompt, { task: 'main', images: batch, signal, onText: onText ? ({ text: t }) => onText(prev + t) : undefined });
    full += (full ? '\n\n' : '') + text.trim();
  }
  await store.setText(doc.id, full);
  return docs().patch(doc.id, { status: 'ready', chars: full.length, words: countWords(full), ocr: true });
}

export async function docText(id) {
  const t = await store.getText(id);
  return t || '';
}

export function touchDoc(id) { const d = docs().get(id); if (d) docs().patch(id, { lastUsedAt: now() }); }
