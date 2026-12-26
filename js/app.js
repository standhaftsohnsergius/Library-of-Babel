import {
  BASE,
  CHARS_PER_LINE,
  LIMITS,
  LINES_PER_PAGE,
  PAGE_LEN,
  clampAddress,
  findPageForText,
  formatHexShort,
  getPage,
  moveHex,
  normalizeHex,
  randomAddress,
  stepAddress,
} from './babel-engine.js';
import { createBabelAudio } from './babel-audio.js';
import { createGallery3D } from './gallery-3d.js';
import { findOracleWords } from './babel-oracle.js';

const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const DEFAULT_ADDR = { hex: 'borges', wall: 1, shelf: 1, vol: 1, page: 1 };
const DEFAULT_HINT = 'WASD — ходьба · Q/E или мышь — обзор · Shift/Ctrl — этажи';
const BOOKMARKS_KEY = 'babel-bookmarks';

const el = {
  themeBtn: document.getElementById('theme-btn'),
  audioBtn: document.getElementById('audio-btn'),
  audioVol: document.getElementById('audio-vol'),
  gallerySection: document.getElementById('gallery-section'),
  galleryBody: document.getElementById('gallery-body'),
  galleryViewport: document.getElementById('gallery-viewport'),
  galleryBadge: document.getElementById('gallery-hall-badge'),
  galleryHover: document.getElementById('gallery-hover-info'),
  galleryToggleBtn: document.getElementById('gallery-toggle-btn'),
  galleryFsBtn: document.getElementById('gallery-fs-btn'),
  compassFov: document.getElementById('compass-fov'),
  bookTooltip: document.getElementById('book-tooltip'),
  readerModal: document.getElementById('reader-modal'),
  readerTitle: document.getElementById('reader-title'),
  readerSub: document.getElementById('reader-sub'),
  readerOracleBtn: document.getElementById('reader-oracle-btn'),
  readerOracleBar: document.getElementById('reader-oracle-bar'),
  readerBmBtn: document.getElementById('reader-bm-btn'),
  readerCpBtn: document.getElementById('reader-cp-btn'),
  readerCloseBtn: document.getElementById('reader-close-btn'),
  readerText: document.getElementById('reader-text'),
  readerPrevBtn: document.getElementById('reader-prev-btn'),
  readerPcnt: document.getElementById('reader-pcnt'),
  readerNextBtn: document.getElementById('reader-next-btn'),
  readerToFolioBtn: document.getElementById('reader-to-folio-btn'),
  navNorth: document.getElementById('nav-north'),
  navSouth: document.getElementById('nav-south'),
  navUp: document.getElementById('nav-up'),
  navDown: document.getElementById('nav-down'),
  tabSearch: document.getElementById('tab-search'),
  tabCoords: document.getElementById('tab-coords'),
  tabBookmarks: document.getElementById('tab-bookmarks'),
  panelSearch: document.getElementById('panel-search'),
  panelCoords: document.getElementById('panel-coords'),
  panelBookmarks: document.getElementById('panel-bookmarks'),
  bmCount: document.getElementById('bm-count'),
  bookmarksEmpty: document.getElementById('bookmarks-empty'),
  bookmarksList: document.getElementById('bookmarks-list'),
  hex: document.getElementById('ih'),
  hexLen: document.getElementById('hex-len'),
  hexCaption: document.getElementById('hex-caption'),
  wall: document.getElementById('iw'),
  shelf: document.getElementById('is'),
  vol: document.getElementById('iv'),
  page: document.getElementById('ip'),
  goBtn: document.getElementById('go-btn'),
  rndBtn: document.getElementById('rnd-btn'),
  rndCBtn: document.getElementById('rnd-c-btn'),
  cpAddrBtn: document.getElementById('cp-addr-btn'),
  cpLinkBtn: document.getElementById('cp-link-btn'),
  oracleBtn: document.getElementById('oracle-btn'),
  oracleBar: document.getElementById('oracle-bar'),
  oracleSummary: document.getElementById('oracle-summary'),
  oracleWords: document.getElementById('oracle-words'),
  oracleHuntBtn: document.getElementById('oracle-hunt-btn'),
  bookmarkBtn: document.getElementById('bookmark-btn'),
  readingModeBtn: document.getElementById('reading-mode-btn'),
  bmSaveBar: document.getElementById('bm-save-bar'),
  bmLabelInp: document.getElementById('bm-label-inp'),
  bmSaveConfirm: document.getElementById('bm-save-confirm'),
  bmSaveCancel: document.getElementById('bm-save-cancel'),
  folioLinkBtn: document.getElementById('folio-link-btn'),
  cpTxtBtn: document.getElementById('cp-txt-btn'),
  dlBtn: document.getElementById('dl-btn'),
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  psec: document.getElementById('psec'),
  padr: document.getElementById('padr'),
  folioRunning: document.getElementById('folio-running'),
  gutter: document.getElementById('folio-gutter'),
  ptext: document.getElementById('ptext'),
  pstat: document.getElementById('pstat'),
  pcnt: document.getElementById('pcnt'),
  sinp: document.getElementById('sinp'),
  sBtn: document.getElementById('s-btn'),
  sres: document.getElementById('sres'),
  saddr: document.getElementById('saddr'),
  sEditAddrBtn: document.getElementById('s-edit-addr-btn'),
  sCpLinkBtn: document.getElementById('s-cp-link-btn'),
  swarn: document.getElementById('swarn'),
  toasts: document.getElementById('toasts'),
};

let currentAddr = clampAddress(DEFAULT_ADDR);
let currentText = '';
let currentHl = { pos: -1, len: 0 };
let searchMode = 'noise';
let readerInFullscreen = false;
let oracleEnabled = false;
let currentOracleMatches = [];

let bookmarks = [];
try {
  const rawBm = JSON.parse(localStorage.getItem(BOOKMARKS_KEY) || '[]');
  if (Array.isArray(rawBm)) bookmarks = rawBm;
} catch {
  bookmarks = [];
}

let savedVol = 0.55;
try {
  const raw = Number.parseFloat(localStorage.getItem('babel-audio-vol'));
  if (Number.isFinite(raw)) savedVol = Math.max(0, Math.min(1, raw));
} catch {
  // ignore storage errors
}
const audio = createBabelAudio({ volume: savedVol });
let gallery = null;

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function toRoman(num) {
  let n = Math.max(1, Number.parseInt(num, 10) || 1);
  const table = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let out = '';
  for (const [val, sym] of table) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function pluralChars(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'знак';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'знака';
  return 'знаков';
}

function pluralWords(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'слово';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'слова';
  return 'слов';
}

function toast(msg) {
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = msg;
  el.toasts.appendChild(node);
  setTimeout(() => node.remove(), 2600);
}

function copyText(text, successMsg) {
  if (!navigator.clipboard) {
    toast('Буфер обмена недоступен');
    return;
  }
  navigator.clipboard.writeText(text)
    .then(() => toast(successMsg))
    .catch(() => toast('Не удалось скопировать'));
}

// --- Линейка номеров строк для фолианта ---
function initGutter() {
  const rows = [];
  for (let i = 1; i <= LINES_PER_PAGE; i++) {
    if (i === 1 || i % 10 === 0) {
      rows.push(String(i).padStart(2, '0'));
    } else {
      rows.push(' ');
    }
  }
  el.gutter.textContent = rows.join('\n');
}

// --- Переключение темы ---
function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  const label = next === 'dark' ? 'Включить светлую тему «Пергамент»' : 'Включить тёмную тему «Полуночный зал»';
  el.themeBtn.title = label;
  el.themeBtn.setAttribute('aria-label', label);
  gallery?.setTheme(next);
  try {
    localStorage.setItem('babel-theme', next);
  } catch {
    // ignore storage errors
  }
}

el.themeBtn.addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

// --- Переключение вкладок ---
const TAB_CONFIG = [
  { name: 'search', tab: el.tabSearch, panel: el.panelSearch },
  { name: 'coords', tab: el.tabCoords, panel: el.panelCoords },
  { name: 'bookmarks', tab: el.tabBookmarks, panel: el.panelBookmarks },
];

function setActiveTab(tabName, { focus = false } = {}) {
  const target = TAB_CONFIG.find((t) => t.name === tabName) || TAB_CONFIG[0];
  TAB_CONFIG.forEach(({ name, tab, panel }) => {
    const active = name === target.name;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    panel.hidden = !active;
  });
  if (focus) {
    target.tab.focus();
  }
}

TAB_CONFIG.forEach(({ name, tab }, idx) => {
  tab.addEventListener('click', () => setActiveTab(name));
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const next = TAB_CONFIG[(idx + delta + TAB_CONFIG.length) % TAB_CONFIG.length];
      setActiveTab(next.name, { focus: true });
    }
  });
});

// --- Синхронизация схемы гексагона ---
function syncHexMap(wallNum) {
  const w = Math.max(1, Math.min(LIMITS.walls, Number.parseInt(wallNum, 10) || 1));
  document.querySelectorAll('.hex-wall').forEach((node) => {
    const active = Number.parseInt(node.dataset.wall, 10) === w;
    node.classList.toggle('active', active);
    node.setAttribute('aria-pressed', String(active));
  });
  el.hexCaption.textContent = `Выбрана стена ${ROMAN[w]} · 5 полок × 32 тома × 410 стр.`;
}

document.querySelectorAll('.hex-wall').forEach((node) => {
  const chooseWall = () => {
    const w = node.dataset.wall;
    el.wall.value = w;
    syncHexMap(w);
  };
  node.addEventListener('click', chooseWall);
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      chooseWall();
    }
  });
});

el.wall.addEventListener('input', () => syncHexMap(el.wall.value));

// --- Работа с адресами и рендер страницы ---
function updateHexLen() {
  const norm = normalizeHex(el.hex.value);
  const len = el.hex.value.trim() ? norm.length : 0;
  el.hexLen.textContent = `${len} ${pluralChars(len)}`;
}

function getCoordsFromInputs() {
  return clampAddress({
    hex: el.hex.value,
    wall: el.wall.value,
    shelf: el.shelf.value,
    vol: el.vol.value,
    page: el.page.value,
  });
}

function setCoordsToInputs(addr) {
  const a = clampAddress(addr);
  el.hex.value = a.hex;
  el.wall.value = a.wall;
  el.shelf.value = a.shelf;
  el.vol.value = a.vol;
  el.page.value = a.page;
  updateHexLen();
  syncHexMap(a.wall);
}

function buildHash(addr, hlPos = -1, hlLen = 0) {
  const params = new URLSearchParams();
  params.set('h', addr.hex);
  params.set('w', String(addr.wall));
  params.set('s', String(addr.shelf));
  params.set('v', String(addr.vol));
  params.set('p', String(addr.page));
  if (hlPos >= 0 && hlLen > 0) {
    params.set('hl', `${hlPos},${hlLen}`);
  }
  return `#${params.toString()}`;
}

function parseHash() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  if (!params.has('h') && !params.has('w') && !params.has('s') && !params.has('v') && !params.has('p')) {
    return null;
  }
  const addr = clampAddress({
    hex: params.get('h') ?? '1',
    wall: params.get('w') ?? 1,
    shelf: params.get('s') ?? 1,
    vol: params.get('v') ?? 1,
    page: params.get('p') ?? 1,
  });
  let hlPos = -1;
  let hlLen = 0;
  const hl = params.get('hl');
  if (hl) {
    const [pStr, lStr] = hl.split(',');
    const p = Number.parseInt(pStr, 10);
    const l = Number.parseInt(lStr, 10);
    if (Number.isFinite(p) && Number.isFinite(l) && p >= 0 && l > 0 && p + l <= PAGE_LEN) {
      hlPos = p;
      hlLen = l;
    }
  }
  return { addr, hlPos, hlLen };
}

function formatLines(rawText) {
  const lines = [];
  for (let i = 0; i < rawText.length; i += CHARS_PER_LINE) {
    lines.push(rawText.slice(i, i + CHARS_PER_LINE));
  }
  return lines.join('\n');
}

function renderPageHtml(rawText, { hlPos = -1, hlLen = 0, oracleMatches = [] } = {}) {
  const spans = [];
  if (hlPos >= 0 && hlLen > 0 && hlPos < rawText.length) {
    spans.push({
      start: hlPos,
      end: Math.min(rawText.length, hlPos + hlLen),
      cls: 'hl',
      oidx: -1,
      title: '',
    });
  }
  for (let i = 0; i < oracleMatches.length; i++) {
    const m = oracleMatches[i];
    const line = Math.floor(m.start / CHARS_PER_LINE) + 1;
    const col = (m.start % CHARS_PER_LINE) + 1;
    spans.push({
      start: m.start,
      end: m.end,
      cls: 'hl-oracle',
      oidx: i,
      title: `${m.word} · строка ${line}, поз. ${col}`,
    });
  }
  spans.sort((a, b) => a.start - b.start);

  const lines = [];
  let sIdx = 0;

  for (let lineStart = 0; lineStart < rawText.length; lineStart += CHARS_PER_LINE) {
    const lineEnd = Math.min(rawText.length, lineStart + CHARS_PER_LINE);
    while (sIdx < spans.length && spans[sIdx].end <= lineStart) {
      sIdx++;
    }
    if (sIdx >= spans.length || spans[sIdx].start >= lineEnd) {
      lines.push(esc(rawText.slice(lineStart, lineEnd)));
      continue;
    }

    let cursor = lineStart;
    let out = '';
    let k = sIdx;
    while (k < spans.length && spans[k].start < lineEnd) {
      const sp = spans[k];
      const segStart = Math.max(lineStart, sp.start);
      const segEnd = Math.min(lineEnd, sp.end);
      if (segStart > cursor) {
        out += esc(rawText.slice(cursor, segStart));
      }
      const attrs = sp.oidx >= 0
        ? ` class="${sp.cls}" data-oidx="${sp.oidx}" title="${esc(sp.title)}"`
        : ` class="${sp.cls}"`;
      out += `<mark${attrs}>${esc(rawText.slice(segStart, segEnd))}</mark>`;
      cursor = segEnd;
      if (sp.end > lineEnd) break;
      k++;
    }
    if (cursor < lineEnd) {
      out += esc(rawText.slice(cursor, lineEnd));
    }
    lines.push(out);
  }

  return lines.join('\n');
}

function animatePageTurn() {
  el.ptext.classList.remove('page-enter');
  // Перезапуск CSS-анимации
  void el.ptext.offsetWidth;
  el.ptext.classList.add('page-enter');
}

function addressKey(addr) {
  return `${addr.hex}|${addr.wall}|${addr.shelf}|${addr.vol}|${addr.page}`;
}

function saveBookmarks() {
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
  } catch {
    // ignore storage errors
  }
}

function findBookmarkIndex(addr) {
  const key = addressKey(addr);
  return bookmarks.findIndex((b) => addressKey(b) === key);
}

function syncBookmarkButtons() {
  const saved = findBookmarkIndex(currentAddr) >= 0;
  const label = saved ? 'Убрать из закладок' : 'Добавить в закладки';
  [el.bookmarkBtn, el.readerBmBtn].forEach((btn) => {
    if (!btn) return;
    btn.classList.toggle('saved', saved);
    btn.setAttribute('aria-pressed', String(saved));
    btn.title = label;
    btn.setAttribute('aria-label', label);
  });
}

function defaultBookmarkLabel() {
  if (currentHl.len > 0 && currentHl.pos >= 0) {
    const snippet = currentText
      .slice(currentHl.pos, currentHl.pos + currentHl.len)
      .replace(/\s+/g, ' ')
      .trim();
    if (snippet) {
      return snippet.length > 48 ? `${snippet.slice(0, 47)}…` : snippet;
    }
  }
  return `Том ${toRoman(currentAddr.vol)} · Стр. ${currentAddr.page}`;
}

function addBookmark(labelText) {
  const cleanLabel = (labelText || '').trim() || defaultBookmarkLabel();
  const existingIdx = findBookmarkIndex(currentAddr);
  if (existingIdx >= 0) {
    bookmarks[existingIdx] = {
      ...bookmarks[existingIdx],
      label: cleanLabel,
      hlPos: currentHl.pos,
      hlLen: currentHl.len,
    };
  } else {
    bookmarks.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: cleanLabel,
      hex: currentAddr.hex,
      wall: currentAddr.wall,
      shelf: currentAddr.shelf,
      vol: currentAddr.vol,
      page: currentAddr.page,
      hlPos: currentHl.pos,
      hlLen: currentHl.len,
      createdAt: Date.now(),
    });
  }
  saveBookmarks();
  renderBookmarks();
  syncBookmarkButtons();
}

function removeBookmarkByIndex(idx) {
  if (idx < 0 || idx >= bookmarks.length) return;
  bookmarks.splice(idx, 1);
  saveBookmarks();
  renderBookmarks();
  syncBookmarkButtons();
}

function renderBookmarks() {
  if (!el.bmCount || !el.bookmarksEmpty || !el.bookmarksList) return;
  el.bmCount.textContent = String(bookmarks.length);
  el.bookmarksEmpty.hidden = bookmarks.length > 0;
  el.bookmarksList.innerHTML = bookmarks
    .map((bm, idx) => {
      const shortHex = formatHexShort(bm.hex, 8);
      return (
        `<li class="bm-item" data-idx="${idx}">` +
          `<button class="bm-open" type="button">` +
            `<span class="bm-title">${esc(bm.label)}</span>` +
            `<span class="bm-addr">Гекс ${esc(shortHex)} · Стена ${ROMAN[bm.wall] || bm.wall} · Полка ${bm.shelf} · Том ${toRoman(bm.vol)} · Стр. ${bm.page}</span>` +
          `</button>` +
          `<button class="icon-btn bm-del" type="button" aria-label="Удалить закладку" title="Удалить закладку">` +
            `<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">` +
              `<path d="m4.5 4.5 7 7M11.5 4.5l-7 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>` +
            `</svg>` +
          `</button>` +
        `</li>`
      );
    })
    .join('');
}

function renderOracleBars() {
  [el.oracleBtn, el.readerOracleBtn].forEach((btn) => {
    if (!btn) return;
    btn.classList.toggle('active', oracleEnabled);
    btn.setAttribute('aria-pressed', String(oracleEnabled));
  });

  if (!oracleEnabled) {
    el.oracleBar.hidden = true;
    el.readerOracleBar.hidden = true;
    return;
  }

  const n = currentOracleMatches.length;
  const rareCount = currentOracleMatches.filter((m) => m.word.length >= 4).length;
  if (n > 0) {
    const rareNote = rareCount > 0 ? ` · редких (4+ букв): ${rareCount}` : '';
    el.oracleSummary.textContent = `Оракул · Найдено ${n} ${pluralWords(n)}${rareNote}`;
  } else {
    el.oracleSummary.textContent = 'Оракул · На этой странице осмысленных слов не проявилось';
  }

  const chipsHtml = currentOracleMatches
    .map((m, idx) => {
      const line = Math.floor(m.start / CHARS_PER_LINE) + 1;
      const col = (m.start % CHARS_PER_LINE) + 1;
      const rareCls = m.word.length >= 4 ? ' rare' : '';
      return `<button type="button" class="oracle-chip${rareCls}" data-oidx="${idx}" title="Строка ${line}, поз. ${col}">${esc(m.word)}</button>`;
    })
    .join('');

  el.oracleWords.innerHTML = chipsHtml;
  el.oracleBar.hidden = false;

  const readerSummary = n > 0
    ? `<span class="oracle-summary">Оракул · ${n} ${pluralWords(n)}</span>`
    : '<span class="oracle-summary">Оракул · Слов не найдено</span>';
  el.readerOracleBar.innerHTML = `${readerSummary}${chipsHtml}`;
  el.readerOracleBar.hidden = false;
}

function focusOracleWord(container, idx) {
  if (!container) return;
  const marks = [...container.querySelectorAll(`mark.hl-oracle[data-oidx="${idx}"]`)];
  if (marks.length === 0) return;
  marks[0].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  marks.forEach((mark) => {
    mark.classList.remove('oracle-focus');
    void mark.offsetWidth;
    mark.classList.add('oracle-focus');
  });
}

function toggleOracle() {
  oracleEnabled = !oracleEnabled;
  showPage(currentAddr, currentText, {
    hlPos: currentHl.pos,
    hlLen: currentHl.len,
    syncHash: false,
    animate: false,
  });
  if (oracleEnabled) {
    const n = currentOracleMatches.length;
    toast(
      n > 0
        ? `Оракул включён — найдено ${n} ${pluralWords(n)}`
        : 'Оракул включён — слов на этой странице не найдено'
    );
  } else {
    toast('Оракул выключен');
  }
}

function huntRareOracleWord() {
  oracleEnabled = true;
  const maxAttempts = 45;
  let best = null;
  let bestMaxLen = 0;
  let bestCount = 0;

  for (let i = 0; i < maxAttempts; i++) {
    const addr = randomAddress({ hexLength: 16 });
    const text = getPage(addr);
    const matches = findOracleWords(text);
    if (matches.length === 0) continue;
    let curMax = 0;
    for (const m of matches) {
      if (m.word.length > curMax) curMax = m.word.length;
    }
    if (curMax > bestMaxLen || (curMax === bestMaxLen && matches.length > bestCount)) {
      best = { addr, matches };
      bestMaxLen = curMax;
      bestCount = matches.length;
    }
    if (curMax >= 4) break;
  }

  if (!best) {
    renderOracleBars();
    toast('На проверенных страницах редких слов не встретилось — попробуйте ещё раз');
    return;
  }

  const longest = best.matches.reduce((a, b) => (b.word.length > a.word.length ? b : a));
  const rest = best.matches.length - 1;
  audio.playHallGlide('north');
  openAddress(best.addr);
  gallery?.flyToSearchTarget(best.addr);
  scrollToPage();
  toast(
    rest > 0
      ? `Оракул нашёл «${longest.word}» и ещё ${rest} ${pluralWords(rest)}`
      : `Оракул нашёл слово «${longest.word}»`
  );
}

function syncReaderModal() {
  if (!el.readerModal) return;
  el.readerTitle.textContent =
    `Том ${toRoman(currentAddr.vol)} · Полка ${currentAddr.shelf} · Стена ${ROMAN[currentAddr.wall]} · Стр. ${currentAddr.page} из ${LIMITS.pages}`;
  el.readerSub.textContent = `Гексагон ${formatHexShort(currentAddr.hex, 28)}`;
  if (currentHl.pos >= 0 && currentHl.len > 0 || currentOracleMatches.length > 0) {
    el.readerText.innerHTML = renderPageHtml(currentText, {
      hlPos: currentHl.pos,
      hlLen: currentHl.len,
      oracleMatches: currentOracleMatches,
    });
  } else {
    el.readerText.textContent = formatLines(currentText);
  }
  el.readerPcnt.textContent = `${currentAddr.page} / ${LIMITS.pages}`;
  syncBookmarkButtons();
  renderOracleBars();
}

function openReaderModal({ inFullscreen = false } = {}) {
  readerInFullscreen = inFullscreen;
  if (inFullscreen) {
    el.galleryBody.appendChild(el.readerModal);
    el.readerModal.classList.remove('modal-fixed');
    document.body.style.overflow = '';
  } else {
    document.body.appendChild(el.readerModal);
    el.readerModal.classList.add('modal-fixed');
    document.body.style.overflow = 'hidden';
  }
  el.readerToFolioBtn.hidden = !inFullscreen;
  el.bookTooltip.hidden = true;
  syncReaderModal();
  el.readerModal.hidden = false;
  gallery?.setInputBlocked(true);
}

function closeReaderModal() {
  if (!el.readerModal || el.readerModal.hidden) return;
  el.readerModal.hidden = true;
  document.body.style.overflow = '';
  gallery?.setInputBlocked(false);
}

function showPage(addr, rawText, { hlPos = -1, hlLen = 0, syncHash = true, animate = true } = {}) {
  currentAddr = clampAddress(addr);
  currentText = rawText;
  currentHl = hlPos >= 0 && hlLen > 0 ? { pos: hlPos, len: hlLen } : { pos: -1, len: 0 };

  if (oracleEnabled) {
    const excludeRange = currentHl.len > 0
      ? { start: currentHl.pos, end: currentHl.pos + currentHl.len }
      : null;
    currentOracleMatches = findOracleWords(rawText, { excludeRange });
  } else {
    currentOracleMatches = [];
  }

  const shortHex = formatHexShort(currentAddr.hex, 8);
  el.padr.innerHTML =
    `Гекс <span>${esc(shortHex)}</span> &middot; ` +
    `Стена <span>${currentAddr.wall}</span> &middot; ` +
    `Полка <span>${currentAddr.shelf}</span> &middot; ` +
    `Том <span>${currentAddr.vol}</span> &middot; ` +
    `Стр. <span>${currentAddr.page}</span>`;
  el.padr.title = `Гексагон: ${currentAddr.hex} — нажмите, чтобы открыть в координатах`;
  el.folioRunning.textContent = `ТОМ ${toRoman(currentAddr.vol)} · СТРАНИЦА ${currentAddr.page} ИЗ ${LIMITS.pages}`;

  if (currentHl.pos >= 0 && currentHl.len > 0 || currentOracleMatches.length > 0) {
    el.ptext.innerHTML = renderPageHtml(rawText, {
      hlPos: currentHl.pos,
      hlLen: currentHl.len,
      oracleMatches: currentOracleMatches,
    });
  } else {
    el.ptext.textContent = formatLines(rawText);
  }

  if (animate) animatePageTurn();

  const spaces = (rawText.match(/ /g) || []).length;
  const nonSpace = rawText.length - spaces;
  el.pstat.textContent = `${PAGE_LEN} знаков · ${nonSpace} символов · ${spaces} пробелов · ${BASE} в алфавите`;
  el.pcnt.textContent = `${currentAddr.page} / ${LIMITS.pages}`;

  syncBookmarkButtons();
  renderOracleBars();
  if (el.readerModal && !el.readerModal.hidden) {
    syncReaderModal();
  }

  if (syncHash) {
    const hash = buildHash(currentAddr, currentHl.pos, currentHl.len);
    if (window.location.hash !== hash) {
      history.replaceState(null, '', hash);
    }
  }
}

function updateGalleryHud(addr) {
  const shortHex = formatHexShort(addr.hex, 7);
  el.galleryBadge.textContent = `Зал: ${shortHex} · Стена ${ROMAN[addr.wall]}`;
  el.galleryBadge.title = `Гексагон: ${addr.hex}`;
  document.querySelectorAll('.hud-wall').forEach((btn) => {
    btn.classList.toggle('active', Number.parseInt(btn.dataset.lookWall, 10) === addr.wall);
  });
}

function openAddress(addr, options = {}) {
  const a = clampAddress(addr);
  setCoordsToInputs(a);
  const text = getPage(a);
  showPage(a, text, options);
  updateGalleryHud(a);
  if (!options.skipGallery) {
    gallery?.focusAddress(a, { animate: options.animate !== false });
  }
}

function navigateHall(direction) {
  const nextHex = moveHex(currentAddr.hex, direction);
  const nextAddr = { ...currentAddr, hex: nextHex };
  audio.playHallGlide(direction);

  if (gallery) {
    const started = gallery.flyToDirection(direction, nextHex, () => {
      openAddress(nextAddr, { skipGallery: true, animate: true });
    });
    if (!started) return;
  } else {
    openAddress(nextAddr, { skipGallery: true, animate: true });
  }
}

function scrollToPage() {
  el.psec.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function buildShareUrl(addr, hlPos = -1, hlLen = 0) {
  const url = new URL(window.location.href);
  url.hash = buildHash(addr, hlPos, hlLen);
  return url.toString();
}

function formatAddressText(addr) {
  return `Гексагон: ${addr.hex}\nСтена: ${addr.wall}, Полка: ${addr.shelf}, Том: ${addr.vol}, Страница: ${addr.page}`;
}

function runSearch() {
  const q = el.sinp.value;
  el.sres.classList.remove('vis');
  el.swarn.classList.remove('vis');

  if (!q.trim()) {
    toast('Введите текст для поиска');
    return;
  }

  const result = findPageForText(q, { mode: searchMode });
  if (!result) {
    el.swarn.classList.add('vis');
    return;
  }

  // Восстанавливаем страницу прямым вызовом getPage по вычисленному адресу,
  // подтверждая настоящую обратимость биекции.
  const reconstructed = getPage(result);
  setCoordsToInputs(result);
  showPage(result, reconstructed, { hlPos: result.pos, hlLen: result.len });
  updateGalleryHud(result);
  audio.playHallGlide('north');
  gallery?.flyToSearchTarget(result);

  const shortHex = formatHexShort(result.hex, 8);
  el.saddr.textContent =
    `Гекс ${shortHex} (${result.hex.length} ${pluralChars(result.hex.length)}) · ` +
    `Стена ${result.wall} · Полка ${result.shelf} · Том ${result.vol} · Стр. ${result.page} · позиция ${result.pos + 1}`;
  el.saddr.title = result.hex;
  el.sres.dataset.shareUrl = buildShareUrl(result, result.pos, result.len);
  el.sres.classList.add('vis');

  if (el.gallerySection && !el.gallerySection.classList.contains('collapsed')) {
    el.gallerySection.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else {
    scrollToPage();
  }
}

// --- Обработчики событий ---
el.hex.addEventListener('input', updateHexLen);

el.goBtn.addEventListener('click', () => {
  const next = getCoordsFromInputs();
  const sameAddr =
    next.hex === currentAddr.hex &&
    next.wall === currentAddr.wall &&
    next.shelf === currentAddr.shelf &&
    next.vol === currentAddr.vol &&
    next.page === currentAddr.page;
  audio.playPageWhisper();
  openAddress(next, sameAddr ? { hlPos: currentHl.pos, hlLen: currentHl.len } : {});
  scrollToPage();
});

[el.wall, el.shelf, el.vol, el.page].forEach((input) => {
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      el.goBtn.click();
    }
  });
});

el.hex.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    el.goBtn.click();
  }
});

el.rndBtn.addEventListener('click', () => {
  const addr = randomAddress({ hexLength: 16 });
  audio.playHallGlide('north');
  openAddress(addr);
  gallery?.flyToSearchTarget(addr);
  scrollToPage();
});

el.rndCBtn.addEventListener('click', () => {
  setCoordsToInputs(randomAddress({ hexLength: 16 }));
});

el.prevBtn.addEventListener('click', () => {
  audio.playPageWhisper();
  openAddress(stepAddress(currentAddr, -1));
});

el.nextBtn.addEventListener('click', () => {
  audio.playPageWhisper();
  openAddress(stepAddress(currentAddr, 1));
});

el.padr.addEventListener('click', () => {
  setActiveTab('coords');
  el.panelCoords.scrollIntoView({ behavior: 'smooth', block: 'center' });
});

el.sEditAddrBtn.addEventListener('click', () => {
  setActiveTab('coords');
});

el.cpAddrBtn.addEventListener('click', () => {
  copyText(formatAddressText(getCoordsFromInputs()), 'Адрес скопирован');
});

el.cpLinkBtn.addEventListener('click', () => {
  copyText(buildShareUrl(getCoordsFromInputs()), 'Ссылка скопирована');
});

el.folioLinkBtn.addEventListener('click', () => {
  const url = buildShareUrl(currentAddr, currentHl.pos, currentHl.len);
  copyText(url, 'Ссылка на страницу скопирована');
});

el.oracleBtn.addEventListener('click', toggleOracle);
el.readerOracleBtn.addEventListener('click', toggleOracle);
el.oracleHuntBtn.addEventListener('click', huntRareOracleWord);

el.oracleWords.addEventListener('click', (e) => {
  const chip = e.target.closest('.oracle-chip');
  if (!chip) return;
  const idx = Number.parseInt(chip.dataset.oidx, 10);
  if (Number.isFinite(idx)) focusOracleWord(el.ptext, idx);
});

el.readerOracleBar.addEventListener('click', (e) => {
  const chip = e.target.closest('.oracle-chip');
  if (!chip) return;
  const idx = Number.parseInt(chip.dataset.oidx, 10);
  if (Number.isFinite(idx)) focusOracleWord(el.readerText, idx);
});

el.bookmarkBtn.addEventListener('click', () => {
  const existingIdx = findBookmarkIndex(currentAddr);
  if (existingIdx >= 0) {
    removeBookmarkByIndex(existingIdx);
    toast('Закладка удалена');
    return;
  }
  el.bmSaveBar.hidden = false;
  el.bmLabelInp.value = defaultBookmarkLabel();
  el.bmLabelInp.focus();
  el.bmLabelInp.select();
});

el.bmSaveConfirm.addEventListener('click', () => {
  addBookmark(el.bmLabelInp.value);
  el.bmSaveBar.hidden = true;
  toast('Страница добавлена в закладки');
});

el.bmSaveCancel.addEventListener('click', () => {
  el.bmSaveBar.hidden = true;
});

el.bmLabelInp.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    el.bmSaveConfirm.click();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    el.bmSaveBar.hidden = true;
  }
});

el.bookmarksList.addEventListener('click', (e) => {
  const item = e.target.closest('.bm-item');
  if (!item) return;
  const idx = Number.parseInt(item.dataset.idx, 10);
  if (!Number.isFinite(idx) || idx < 0 || idx >= bookmarks.length) return;

  if (e.target.closest('.bm-del')) {
    removeBookmarkByIndex(idx);
    toast('Закладка удалена');
    return;
  }

  if (e.target.closest('.bm-open')) {
    const bm = bookmarks[idx];
    closeReaderModal();
    audio.playHallGlide('north');
    openAddress(bm, {
      hlPos: Number.isFinite(bm.hlPos) ? bm.hlPos : -1,
      hlLen: Number.isFinite(bm.hlLen) ? bm.hlLen : 0,
    });
    gallery?.flyToSearchTarget(bm);
    if (el.gallerySection && !el.gallerySection.classList.contains('collapsed')) {
      el.gallerySection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      scrollToPage();
    }
  }
});

el.readingModeBtn.addEventListener('click', () => {
  openReaderModal({ inFullscreen: false });
});

el.readerCloseBtn.addEventListener('click', closeReaderModal);
el.readerModal.addEventListener('click', (e) => {
  if (e.target === el.readerModal) closeReaderModal();
});
el.readerPrevBtn.addEventListener('click', () => el.prevBtn.click());
el.readerNextBtn.addEventListener('click', () => el.nextBtn.click());
el.readerCpBtn.addEventListener('click', () => el.cpTxtBtn.click());
el.readerBmBtn.addEventListener('click', () => {
  const existingIdx = findBookmarkIndex(currentAddr);
  if (existingIdx >= 0) {
    removeBookmarkByIndex(existingIdx);
    toast('Закладка удалена');
  } else {
    addBookmark(defaultBookmarkLabel());
    toast('Страница добавлена в закладки');
  }
});
el.readerToFolioBtn.addEventListener('click', () => {
  closeReaderModal();
  if (document.fullscreenElement) {
    document.exitFullscreen?.().finally(() => setTimeout(scrollToPage, 120));
  } else {
    scrollToPage();
  }
});

el.sCpLinkBtn.addEventListener('click', () => {
  const url = el.sres.dataset.shareUrl || buildShareUrl(currentAddr, currentHl.pos, currentHl.len);
  copyText(url, 'Ссылка на фрагмент скопирована');
});

el.cpTxtBtn.addEventListener('click', () => {
  if (!currentText) {
    toast('Сначала откройте страницу');
    return;
  }
  copyText(formatLines(currentText), 'Текст страницы скопирован');
});

el.dlBtn.addEventListener('click', () => {
  if (!currentText) {
    toast('Сначала откройте страницу');
    return;
  }
  const formatted = formatLines(currentText);
  const blob = new Blob([formatted], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const shortHex = formatHexShort(currentAddr.hex, 6).replace('…', '_');
  a.href = url;
  a.download = `babel_${shortHex}_w${currentAddr.wall}_s${currentAddr.shelf}_v${currentAddr.vol}_p${currentAddr.page}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Файл сохранён');
});

document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    searchMode = btn.dataset.mode === 'spaces' ? 'spaces' : 'noise';
    document.querySelectorAll('.mode-btn').forEach((b) => {
      const isActive = b === btn;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-pressed', String(isActive));
    });
  });
});

document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    el.sinp.value = chip.dataset.q || '';
    runSearch();
  });
});

el.sBtn.addEventListener('click', runSearch);
el.sinp.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    runSearch();
  }
});

// Аккордеон
document.querySelectorAll('.ah').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.t;
    const body = document.getElementById(id);
    const wasOpen = body.classList.contains('open');

    document.querySelectorAll('.ab.open').forEach((b) => b.classList.remove('open'));
    document.querySelectorAll('.ah.open').forEach((h) => {
      h.classList.remove('open');
      h.setAttribute('aria-expanded', 'false');
    });

    if (!wasOpen) {
      body.classList.add('open');
      btn.classList.add('open');
      btn.setAttribute('aria-expanded', 'true');
    }
  });
});

// Навигация стрелками и Escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (el.readerModal && !el.readerModal.hidden) {
      e.preventDefault();
      closeReaderModal();
      return;
    }
    if (el.bmSaveBar && !el.bmSaveBar.hidden) {
      e.preventDefault();
      el.bmSaveBar.hidden = true;
      return;
    }
  }
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.target.getAttribute('role') === 'tab' || e.target.classList.contains('hex-wall')) return;
  if (e.key === 'ArrowLeft') el.prevBtn.click();
  if (e.key === 'ArrowRight') el.nextBtn.click();
});

// Открытие по ссылке (#h=...&w=...&s=...&v=...&p=...)
function applyHashFromUrl() {
  const parsed = parseHash();
  if (!parsed) return false;
  openAddress(parsed.addr, {
    hlPos: parsed.hlPos,
    hlLen: parsed.hlLen,
    syncHash: false,
    animate: false,
  });
  return true;
}

window.addEventListener('hashchange', applyHashFromUrl);

// --- Управление фоновой музыкой Древнего Вавилона ---
const AUDIO_ENABLED_KEY = 'babel-audio-enabled';
let audioDesired = true;
try {
  if (localStorage.getItem(AUDIO_ENABLED_KEY) === '0') {
    audioDesired = false;
  }
} catch {
  // ignore storage errors
}

function syncAudioUi(playing, { armed = false } = {}) {
  el.audioBtn.classList.toggle('playing', playing);
  el.audioBtn.classList.toggle('armed', !playing && armed);
  el.audioBtn.setAttribute('aria-pressed', String(playing));
  let label = 'Включить фоновую музыку Древнего Вавилона';
  if (playing) {
    label = 'Выключить музыку Древнего Вавилона';
  } else if (armed) {
    label = 'Музыка включена по умолчанию — запустится при первом клике или нажатии';
  }
  el.audioBtn.setAttribute('aria-label', label);
  el.audioBtn.title = label;
}

const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'click'];
let unlockListenersAttached = false;
let unlockInFlight = false;

function removeAudioUnlockListeners() {
  if (!unlockListenersAttached) return;
  unlockListenersAttached = false;
  UNLOCK_EVENTS.forEach((evt) => {
    window.removeEventListener(evt, unlockAudioOnGesture, { capture: true });
  });
}

async function unlockAudioOnGesture(e) {
  if (!audioDesired || audio.isPlaying || unlockInFlight) return;
  if (e.target instanceof Element && e.target.closest('#audio-btn')) return;
  unlockInFlight = true;
  try {
    const started = await audio.start();
    if (started) {
      removeAudioUnlockListeners();
      syncAudioUi(true);
    }
  } catch {
    removeAudioUnlockListeners();
    syncAudioUi(false);
  } finally {
    unlockInFlight = false;
  }
}

function attachAudioUnlockListeners() {
  if (unlockListenersAttached || !audioDesired) return;
  unlockListenersAttached = true;
  UNLOCK_EVENTS.forEach((evt) => {
    window.addEventListener(evt, unlockAudioOnGesture, { capture: true });
  });
}

el.audioVol.value = String(savedVol);
el.audioVol.addEventListener('input', () => {
  const v = Number.parseFloat(el.audioVol.value);
  audio.setVolume(v);
  try {
    localStorage.setItem('babel-audio-vol', String(v));
  } catch {
    // ignore storage errors
  }
});

el.audioBtn.addEventListener('click', async () => {
  removeAudioUnlockListeners();
  try {
    const playing = await audio.toggle();
    audioDesired = playing;
    try {
      localStorage.setItem(AUDIO_ENABLED_KEY, playing ? '1' : '0');
    } catch {
      // ignore storage errors
    }
    syncAudioUi(playing);
    toast(playing ? 'Звучит эмбиент Древнего Вавилона' : 'Музыка приостановлена');
  } catch {
    toast('Аудио недоступно в этом браузере');
  }
});

// --- Управление 3D-залом ---
el.navNorth.addEventListener('click', () => navigateHall('north'));
el.navSouth.addEventListener('click', () => navigateHall('south'));
el.navUp.addEventListener('click', () => navigateHall('up'));
el.navDown.addEventListener('click', () => navigateHall('down'));

document.querySelectorAll('.hud-wall').forEach((btn) => {
  btn.addEventListener('click', () => {
    const w = Number.parseInt(btn.dataset.lookWall, 10) || 1;
    gallery?.lookAtWall(w);
    document.querySelectorAll('.hud-wall').forEach((b) => b.classList.toggle('active', b === btn));
    el.galleryBadge.textContent = `Зал: ${formatHexShort(currentAddr.hex, 7)} · Обзор: Стена ${ROMAN[w]}`;
  });
});

el.galleryToggleBtn.addEventListener('click', () => {
  const collapsed = el.gallerySection.classList.toggle('collapsed');
  el.galleryToggleBtn.setAttribute('aria-expanded', String(!collapsed));
  el.galleryToggleBtn.title = collapsed ? 'Развернуть 3D-зал' : 'Свернуть 3D-зал';
  el.galleryToggleBtn.setAttribute('aria-label', el.galleryToggleBtn.title);
  gallery?.setPaused(collapsed);
  if (!collapsed) {
    setTimeout(() => gallery?.resize(), 30);
  }
});

el.galleryFsBtn.addEventListener('click', () => {
  if (document.fullscreenElement) {
    document.exitFullscreen?.();
  } else if (el.gallerySection.requestFullscreen) {
    el.gallerySection.requestFullscreen().catch(() => toast('Полный экран недоступен'));
  }
});

document.addEventListener('fullscreenchange', () => {
  const isFs = document.fullscreenElement === el.gallerySection;
  if (isFs) {
    el.gallerySection.appendChild(el.toasts);
  } else {
    document.body.appendChild(el.toasts);
    if (!el.readerModal.hidden && readerInFullscreen) {
      closeReaderModal();
    }
  }
  setTimeout(() => gallery?.resize(), 50);
});

// Инициализация
initGutter();
renderBookmarks();
gallery = createGallery3D(el.galleryViewport, {
  onSelectBook({ wall, shelf, vol }) {
    audio.playPageWhisper();
    openAddress({ hex: currentAddr.hex, wall, shelf, vol, page: 1 });
    toast(`Открыт том ${toRoman(vol)}, полка ${shelf}, стена ${ROMAN[wall]}`);
    el.psec.classList.remove('folio-pulse');
    void el.psec.offsetWidth;
    el.psec.classList.add('folio-pulse');
    if (document.fullscreenElement === el.gallerySection) {
      openReaderModal({ inFullscreen: true });
    } else {
      scrollToPage();
    }
  },
  onNavigate(direction) {
    navigateHall(direction);
  },
  onWalkHall(direction) {
    const nextHex = moveHex(currentAddr.hex, direction);
    audio.playHallGlide(direction);
    gallery?.setHexVisual(nextHex);
    openAddress({ ...currentAddr, hex: nextHex }, { skipGallery: true, animate: true });
  },
  onHoverBook(info) {
    if (info) {
      el.galleryHover.textContent = `Стена ${ROMAN[info.wall]} · Полка ${info.shelf} · Том ${toRoman(info.vol)} — нажмите, чтобы открыть`;
    } else {
      el.galleryHover.textContent = DEFAULT_HINT;
    }
  },
  onHoverInfo(info) {
    if (!info || !el.readerModal.hidden) {
      el.bookTooltip.hidden = true;
      return;
    }
    if (info.type === 'book') {
      el.bookTooltip.innerHTML =
        `<div class="bt-title">Стена ${ROMAN[info.wall]} · Полка ${info.shelf} · Том ${toRoman(info.vol)}</div>` +
        `<div class="bt-sub">Клик ЛКМ — открыть том</div>`;
    } else if (info.type === 'portal') {
      const label = info.direction === 'north' ? 'Северный зал' : 'Южный зал';
      el.bookTooltip.innerHTML =
        `<div class="bt-title">${label}</div>` +
        `<div class="bt-sub">Клик ЛКМ — перейти</div>`;
    } else {
      el.bookTooltip.hidden = true;
      return;
    }
    const rect = el.galleryViewport.getBoundingClientRect();
    const x = Math.max(8, Math.min(rect.width - 230, info.clientX - rect.left));
    const y = Math.max(52, Math.min(rect.height - 16, info.clientY - rect.top));
    el.bookTooltip.style.left = `${x}px`;
    el.bookTooltip.style.top = `${y}px`;
    el.bookTooltip.hidden = false;
  },
  onCameraRotate(yaw) {
    if (!el.compassFov) return;
    const deg = ((-yaw * 180) / Math.PI).toFixed(1);
    el.compassFov.setAttribute('transform', `rotate(${deg} 36 36)`);
  },
});

applyTheme(document.documentElement.dataset.theme || 'dark');
if (!applyHashFromUrl()) {
  openAddress(DEFAULT_ADDR, { syncHash: false, animate: false });
}

if (audioDesired) {
  syncAudioUi(false, { armed: true });
  attachAudioUnlockListeners();
  const autoStart = typeof audio.tryAutoStart === 'function'
    ? audio.tryAutoStart()
    : Promise.resolve(false);
  autoStart
    .then((playing) => {
      if (!audioDesired) return;
      if (playing) {
        removeAudioUnlockListeners();
        syncAudioUi(true);
      }
    })
    .catch(() => {
      // remain armed until first user gesture
    });
} else {
  syncAudioUi(false);
}
