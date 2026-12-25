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

const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const DEFAULT_ADDR = { hex: 'borges', wall: 1, shelf: 1, vol: 1, page: 1 };
const DEFAULT_HINT = 'WASD — ходьба · Q/E или мышь — обзор · Shift/Ctrl — этажи';

const el = {
  themeBtn: document.getElementById('theme-btn'),
  audioBtn: document.getElementById('audio-btn'),
  audioVol: document.getElementById('audio-vol'),
  gallerySection: document.getElementById('gallery-section'),
  galleryViewport: document.getElementById('gallery-viewport'),
  galleryBadge: document.getElementById('gallery-hall-badge'),
  galleryHover: document.getElementById('gallery-hover-info'),
  galleryToggleBtn: document.getElementById('gallery-toggle-btn'),
  galleryFsBtn: document.getElementById('gallery-fs-btn'),
  navNorth: document.getElementById('nav-north'),
  navSouth: document.getElementById('nav-south'),
  navUp: document.getElementById('nav-up'),
  navDown: document.getElementById('nav-down'),
  tabSearch: document.getElementById('tab-search'),
  tabCoords: document.getElementById('tab-coords'),
  panelSearch: document.getElementById('panel-search'),
  panelCoords: document.getElementById('panel-coords'),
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
  folioLinkBtn: document.getElementById('folio-link-btn'),
  cpTxtBtn: document.getElementById('cp-txt-btn'),
  dlBtn: document.getElementById('dl-btn'),
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  psec: document.getElementById('psec'),
  padr: document.getElementById('padr'),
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
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function pluralChars(n) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'знак';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'знака';
  return 'знаков';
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
function setActiveTab(tabName, { focus = false } = {}) {
  const isCoords = tabName === 'coords';
  el.tabSearch.classList.toggle('active', !isCoords);
  el.tabSearch.setAttribute('aria-selected', String(!isCoords));
  el.tabSearch.tabIndex = isCoords ? -1 : 0;
  el.panelSearch.hidden = isCoords;

  el.tabCoords.classList.toggle('active', isCoords);
  el.tabCoords.setAttribute('aria-selected', String(isCoords));
  el.tabCoords.tabIndex = isCoords ? 0 : -1;
  el.panelCoords.hidden = !isCoords;

  if (focus) {
    (isCoords ? el.tabCoords : el.tabSearch).focus();
  }
}

el.tabSearch.addEventListener('click', () => setActiveTab('search'));
el.tabCoords.addEventListener('click', () => setActiveTab('coords'));

[el.tabSearch, el.tabCoords].forEach((tab) => {
  tab.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(tab === el.tabSearch ? 'coords' : 'search', { focus: true });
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

function renderPageHtml(rawText, hlPos, hlLen) {
  const hasHl = hlPos >= 0 && hlLen > 0 && hlPos < rawText.length;
  const hlEnd = hasHl ? Math.min(rawText.length, hlPos + hlLen) : -1;
  const lines = [];

  for (let lineStart = 0; lineStart < rawText.length; lineStart += CHARS_PER_LINE) {
    const lineEnd = Math.min(rawText.length, lineStart + CHARS_PER_LINE);
    if (!hasHl || hlEnd <= lineStart || hlPos >= lineEnd) {
      lines.push(esc(rawText.slice(lineStart, lineEnd)));
      continue;
    }
    const segStart = Math.max(lineStart, hlPos);
    const segEnd = Math.min(lineEnd, hlEnd);
    const before = esc(rawText.slice(lineStart, segStart));
    const mid = esc(rawText.slice(segStart, segEnd));
    const after = esc(rawText.slice(segEnd, lineEnd));
    lines.push(`${before}<mark class="hl">${mid}</mark>${after}`);
  }

  return lines.join('\n');
}

function animatePageTurn() {
  el.ptext.classList.remove('page-enter');
  // Перезапуск CSS-анимации
  void el.ptext.offsetWidth;
  el.ptext.classList.add('page-enter');
}

function showPage(addr, rawText, { hlPos = -1, hlLen = 0, syncHash = true, animate = true } = {}) {
  currentAddr = clampAddress(addr);
  currentText = rawText;

  const shortHex = formatHexShort(currentAddr.hex, 8);
  el.padr.innerHTML =
    `Гекс <span>${esc(shortHex)}</span> &middot; ` +
    `Стена <span>${currentAddr.wall}</span> &middot; ` +
    `Полка <span>${currentAddr.shelf}</span> &middot; ` +
    `Том <span>${currentAddr.vol}</span> &middot; ` +
    `Стр. <span>${currentAddr.page}</span>`;
  el.padr.title = `Гексагон: ${currentAddr.hex} — нажмите, чтобы открыть в координатах`;

  if (hlPos >= 0 && hlLen > 0) {
    el.ptext.innerHTML = renderPageHtml(rawText, hlPos, hlLen);
  } else {
    el.ptext.textContent = formatLines(rawText);
  }

  if (animate) animatePageTurn();

  const spaces = (rawText.match(/ /g) || []).length;
  const nonSpace = rawText.length - spaces;
  el.pstat.textContent = `${PAGE_LEN} знаков · ${nonSpace} символов · ${spaces} пробелов · ${BASE} в алфавите`;
  el.pcnt.textContent = `${currentAddr.page} / ${LIMITS.pages}`;

  if (syncHash) {
    const hash = buildHash(currentAddr, hlPos, hlLen);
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
  const url = el.sres.dataset.shareUrl && window.location.hash.includes('hl=')
    ? el.sres.dataset.shareUrl
    : buildShareUrl(currentAddr);
  copyText(url, 'Ссылка на страницу скопирована');
});

el.sCpLinkBtn.addEventListener('click', () => {
  const url = el.sres.dataset.shareUrl || buildShareUrl(currentAddr);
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

// Навигация стрелками
document.addEventListener('keydown', (e) => {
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
  try {
    const playing = await audio.toggle();
    el.audioBtn.classList.toggle('playing', playing);
    el.audioBtn.setAttribute('aria-pressed', String(playing));
    const label = playing ? 'Выключить музыку Древнего Вавилона' : 'Включить фоновую музыку Древнего Вавилона';
    el.audioBtn.setAttribute('aria-label', label);
    el.audioBtn.title = label;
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
    el.galleryBadge.textContent = `Зал: ${formatHexShort(currentAddr.hex, 7)} · Стена ${ROMAN[w]}`;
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
  setTimeout(() => gallery?.resize(), 50);
});

// Инициализация
initGutter();
gallery = createGallery3D(el.galleryViewport, {
  onSelectBook({ wall, shelf, vol }) {
    audio.playPageWhisper();
    openAddress({ hex: currentAddr.hex, wall, shelf, vol, page: 1 });
    toast(`Открыт том ${vol}, полка ${shelf}, стена ${ROMAN[wall]}`);
    el.psec.classList.remove('folio-pulse');
    void el.psec.offsetWidth;
    el.psec.classList.add('folio-pulse');
    if (document.fullscreenElement) {
      document.exitFullscreen?.().finally(() => setTimeout(scrollToPage, 120));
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
      el.galleryHover.textContent = `Стена ${ROMAN[info.wall]} · Полка ${info.shelf} · Том ${info.vol} — нажмите, чтобы открыть`;
    } else {
      el.galleryHover.textContent = DEFAULT_HINT;
    }
  },
});

applyTheme(document.documentElement.dataset.theme || 'dark');
if (!applyHashFromUrl()) {
  openAddress(DEFAULT_ADDR, { syncHash: false, animate: false });
}
