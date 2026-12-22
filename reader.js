// Step 2: open each reading and count its words.
import * as pdfjs from './vendor/pdf.min.mjs';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;

export const WORDS_PER_PAGE = 400; // used only when we know pages but not words

export function countWords(text) {
  // Chinese and Japanese don't put spaces between words: count about 2 characters as one.
  const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
  const characters = (text.match(cjk) || []).length;
  const words = text.replace(cjk, ' ').match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) || [];
  return words.length + Math.round(characters / 2);
}

export function formatMinutes(minutes) {
  const total = Math.max(1, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}

// Days available, counting both today and the due date. 0 means the date has passed.
export function daysUntil(dateString, now = new Date()) {
  const [y, m, d] = dateString.split('-').map(Number);
  const gap = Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round(gap / 86400000) + 1);
}

function directUrl(url) {
  // Canvas file links open a preview page; /download returns the file itself.
  const u = new URL(url);
  // Google Docs, Slides and Drive files have their own export addresses.
  const google = u.pathname.match(/^\/(document|presentation|file)\/(u\/\d+\/)?d\/(?!e\/)([\w-]+)/);
  if (google && /^(docs|drive)\.google\.com$/.test(u.hostname)) {
    const [, kind, account = '', id] = google;
    if (kind === 'file') return `https://drive.google.com/uc?export=download&id=${id}`;
    return `https://docs.google.com/${kind}/${account}d/${id}/export${kind === 'document' ? '?format=html' : '/pdf'}`;
  }
  if (/\/files\/\d+\/?$/.test(u.pathname)) u.pathname = u.pathname.replace(/\/?$/, '/download');
  return u.href;
}

async function readPdf(buffer) {
  const task = pdfjs.getDocument({ data: buffer, isEvalSupported: false });
  try {
    const pdf = await task.promise;
    let words = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      words += countWords(content.items.map(i => i.str + (i.hasEOL ? ' ' : '')).join(''));
      page.cleanup();
    }
    const pages = pdf.numPages;
    if (words / pages < 30) {
      return { words: pages * WORDS_PER_PAGE, pages, note: `Scanned PDF, ${pages} pages. Rough estimate` };
    }
    return { words, pages, note: `PDF, ${pages} ${pages === 1 ? 'page' : 'pages'}` };
  } finally {
    await task.destroy();
  }
}

function readHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (doc.querySelector('input[type="password"]')) throw new Error('Needs a sign-in. Enter the pages');
  doc.querySelectorAll('script, style, noscript, nav, header, footer, aside, form, svg, template').forEach(e => e.remove());
  const root = doc.querySelector('article, main, [role="main"]') || doc.body;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const parts = [];
  while (walker.nextNode()) parts.push(walker.currentNode.data);
  const words = countWords(parts.join(' '));
  if (words < 100) throw new Error('Not enough text found. Enter the pages');
  return { words, note: 'Web page' };
}

// Sites we need permission for. Google sends exported files from separate addresses.
export function originsFor(url) {
  const u = new URL(url);
  const origins = [`${u.protocol}//${u.hostname}/*`];
  if (/^(docs|drive)\.google\.com$/.test(u.hostname)) {
    origins.push('https://*.googleusercontent.com/*', 'https://drive.usercontent.google.com/*');
  }
  return origins;
}

function readGoogleDoc(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script, style').forEach(e => e.remove());
  const blocks = [...doc.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6')].filter(e => !e.querySelector('p, li'));
  const words = countWords(blocks.map(e => e.textContent).join(' '));
  if (!words) throw new Error('No text found. Enter the pages');

  const links = new Map();
  for (const a of doc.querySelectorAll('a[href^="http"]')) {
    let url = new URL(a.getAttribute('href'));
    // Google wraps links as google.com/url?q=the-real-address
    if (url.hostname === 'www.google.com' && url.pathname === '/url') {
      try { url = new URL(url.searchParams.get('q')); } catch { continue; }
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    url.hash = '';
    const title = a.textContent.replace(/\s+/g, ' ').trim();
    if (title && !links.has(url.href)) links.set(url.href, { url: url.href, title: title.slice(0, 160) });
  }
  return { words, note: `Google Doc, ${words.toLocaleString()} words`, found: [...links.values()] };
}

export async function measure(url) {
  const target = directUrl(url);
  let response;
  try {
    response = await fetch(target, { credentials: 'include', signal: AbortSignal.timeout(45000) });
  } catch {
    throw new Error("Couldn't open it. Enter the pages");
  }
  if (!response.ok) throw new Error(`Site returned error ${response.status}. Enter the pages`);

  const buffer = await response.arrayBuffer();
  const start = new TextDecoder('latin1').decode(buffer.slice(0, 1024));
  if (start.includes('%PDF-')) {
    try {
      return await readPdf(buffer);
    } catch {
      throw new Error("Couldn't read this PDF. Enter the pages");
    }
  }
  if ((response.headers.get('content-type') || '').includes('html')) {
    const html = new TextDecoder().decode(buffer);
    return target.endsWith('/export?format=html') ? readGoogleDoc(html) : readHtml(html);
  }
  throw new Error('Unsupported file type. Enter the pages');
}
