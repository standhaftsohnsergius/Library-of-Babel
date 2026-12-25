import {
  BASE,
  CHARS_PER_LINE,
  LIMITS,
  PAGE_LEN,
  clampAddress,
  findPageForText,
  formatHexShort,
  getPage,
  normalizeHex,
  randomAddress,
  stepAddress,
} from './babel-engine.js';

const el = {
  hex: document.getElementById('ih'),
  hexLen: document.getElementById('hex-len'),
  wall: document.getElementById('iw'),
  shelf: document.getElementById('is'),
  vol: document.getElementById('iv'),
  page: document.getElementById('ip'),
  goBtn: document.getElementById('go-btn'),
  rndBtn: document.getElementById('rnd-btn'),
  rndCBtn: document.getElementById('rnd-c-btn'),
  cpAddrBtn: document.getElementById('cp-addr-btn'),
  cpLinkBtn: document.getElementById('cp-link-btn'),
  cpTxtBtn: document.getElementById('cp-txt-btn'),
  dlBtn: document.getElementById('dl-btn'),
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  psec: document.getElementById('psec'),
  padr: document.getElementById('padr'),
  pempty: document.getElementById('pempty'),
  ptext: document.getElementById('ptext'),
  pstat: document.getElementById('pstat'),
  pcnt: document.getElementById('pcnt'),
  sinp: document.getElementById('sinp'),
  sBtn: document.getElementById('s-btn'),
  sres: document.getElementById('sres'),
  saddr: document.getElementById('saddr'),
  sCpLinkBtn: document.getElementById('s-cp-link-btn'),
  swarn: document.getElementById('swarn'),
  toasts: document.getElementById('toasts'),
};

let currentAddr = clampAddress({ hex: '1', wall: 1, shelf: 1, vol: 1, page: 1 });
let currentText = '';
let searchMode = 'noise';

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
  setTimeout(() => node.remove(), 2800);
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

function showPage(addr, rawText, { hlPos = -1, hlLen = 0, syncHash = true } = {}) {
  currentAddr = clampAddress(addr);
  currentText = rawText;

  const shortHex = formatHexShort(currentAddr.hex, 8);
  el.padr.innerHTML =
    `<span title="${esc(currentAddr.hex)}">Гекс ${esc(shortHex)}</span> &middot; ` +
    `<span>Стена ${currentAddr.wall}</span> &middot; ` +
    `<span>Полка ${currentAddr.shelf}</span> &middot; ` +
    `<span>Том ${currentAddr.vol}</span> &middot; ` +
    `<span>Стр. ${currentAddr.page}</span>`;

  el.pempty.style.display = 'none';
  el.ptext.style.display = 'block';

  if (hlPos >= 0 && hlLen > 0) {
    el.ptext.innerHTML = renderPageHtml(rawText, hlPos, hlLen);
  } else {
    el.ptext.textContent = formatLines(rawText);
  }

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

function openAddress(addr, options = {}) {
  const a = clampAddress(addr);
  setCoordsToInputs(a);
  const text = getPage(a);
  showPage(a, text, options);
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

  const shortHex = formatHexShort(result.hex, 8);
  el.saddr.textContent =
    `Гекс ${shortHex} (${result.hex.length} ${pluralChars(result.hex.length)}) · ` +
    `Стена ${result.wall} · Полка ${result.shelf} · Том ${result.vol} · Стр. ${result.page} · позиция ${result.pos + 1}`;
  el.saddr.title = result.hex;
  el.sres.dataset.shareUrl = buildShareUrl(result, result.pos, result.len);
  el.sres.classList.add('vis');

  scrollToPage();
  setTimeout(() => {
    const mark = el.ptext.querySelector('mark.hl');
    if (mark) mark.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 420);
}

// --- Обработчики событий ---

el.hex.addEventListener('input', updateHexLen);

el.goBtn.addEventListener('click', () => {
  openAddress(getCoordsFromInputs());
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
  openAddress(randomAddress({ hexLength: 16 }));
  scrollToPage();
});

el.rndCBtn.addEventListener('click', () => {
  setCoordsToInputs(randomAddress({ hexLength: 16 }));
});

el.prevBtn.addEventListener('click', () => {
  openAddress(stepAddress(currentAddr, -1));
});

el.nextBtn.addEventListener('click', () => {
  openAddress(stepAddress(currentAddr, 1));
});

el.cpAddrBtn.addEventListener('click', () => {
  copyText(formatAddressText(getCoordsFromInputs()), 'Адрес скопирован!');
});

el.cpLinkBtn.addEventListener('click', () => {
  const addr = getCoordsFromInputs();
  copyText(buildShareUrl(addr), 'Ссылка на страницу скопирована!');
});

el.sCpLinkBtn.addEventListener('click', () => {
  const url = el.sres.dataset.shareUrl || buildShareUrl(currentAddr);
  copyText(url, 'Ссылка на найденный текст скопирована!');
});

el.cpTxtBtn.addEventListener('click', () => {
  if (!currentText) {
    toast('Сначала откройте страницу');
    return;
  }
  copyText(formatLines(currentText), 'Текст скопирован!');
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
  toast('Файл скачан');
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
  });
  return true;
}

window.addEventListener('hashchange', applyHashFromUrl);

updateHexLen();
applyHashFromUrl();
