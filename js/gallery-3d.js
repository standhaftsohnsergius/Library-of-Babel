/**
 * Интерактивный 3D-зал «Библиотеки Вавилона» (Three.js WebGL).
 * Шестиугольный зал с 4 книжными стенами (5 полок × 32 тома = 640 книг),
 * 2 арочными вестибюлями с бесконечной глубиной соседних галерей,
 * тёплыми стеклянными лампами, плавными перелётами между залами и выбором книг.
 */
import * as THREE from '../vendor/three.module.min.js';

const APOTHEM = 5.4;
const SIDE = (2 * APOTHEM) / Math.sqrt(3); // ~6.235
const HALL_HEIGHT = 7.4;
const SHELVES = 5;
const VOLS_PER_SHELF = 32;
const WALLS = 4;
const TOTAL_BOOKS = WALLS * SHELVES * VOLS_PER_SHELF; // 640

// Выходная нормаль и угол камеры (yaw) для каждой из 4 стен
const WALL_DEFS = [
  { wall: 1, label: 'I', nx: -Math.sqrt(3) / 2, nz: -0.5, yaw: Math.PI / 3 },
  { wall: 2, label: 'II', nx: Math.sqrt(3) / 2, nz: -0.5, yaw: -Math.PI / 3 },
  { wall: 3, label: 'III', nx: Math.sqrt(3) / 2, nz: 0.5, yaw: (-2 * Math.PI) / 3 },
  { wall: 4, label: 'IV', nx: -Math.sqrt(3) / 2, nz: 0.5, yaw: (2 * Math.PI) / 3 },
];

const BASE_LEATHER_PALETTE = [
  0x5a2822, // бордовый сафьян
  0x3b2a1e, // тёмный орех
  0x2c3b2f, // состаренный изумруд
  0x263144, // глубокий индиго
  0x6a4a24, // охра / коньячная кожа
  0x473322, // обожжённая умбра
  0x56392d, // терракота
  0x3d3830, // антрацитовый пергамент
];

const HIGHLIGHT_COLOR = new THREE.Color(0xdcb45c);
const HOVER_COLOR = new THREE.Color(0xb8964c);

function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function shortestAngleDiff(from, to) {
  let diff = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function bookIndex(wall, shelf, vol) {
  return ((wall - 1) * SHELVES + (shelf - 1)) * VOLS_PER_SHELF + (vol - 1);
}

function indexToBook(idx) {
  const vol = (idx % VOLS_PER_SHELF) + 1;
  const rem = Math.floor(idx / VOLS_PER_SHELF);
  const shelf = (rem % SHELVES) + 1;
  const wall = Math.floor(rem / SHELVES) + 1;
  return { wall, shelf, vol };
}

// --- Процедурные текстуры (Canvas) ---

function makeStoneTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#25211b';
  ctx.fillRect(0, 0, 256, 256);

  const rnd = mulberry32(1941);
  // Лёгкая фактура известняка и кладки
  for (let i = 0; i < 4200; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const v = 26 + Math.floor(rnd() * 28);
    ctx.fillStyle = `rgba(${v + 8}, ${v + 3}, ${v - 4}, ${0.08 + rnd() * 0.12})`;
    ctx.fillRect(x, y, 2 + rnd() * 4, 2 + rnd() * 4);
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    const offset = (y / 64) % 2 === 0 ? 0 : 64;
    for (let x = offset; x < 256; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWoodTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#312316';
  ctx.fillRect(0, 0, 256, 128);
  const rnd = mulberry32(2015);
  for (let y = 0; y < 128; y++) {
    const shade = 34 + Math.sin(y * 0.24) * 9 + (rnd() - 0.5) * 10;
    ctx.fillStyle = `rgb(${shade + 14}, ${shade}, ${Math.max(8, shade - 12)})`;
    ctx.fillRect(0, y, 256, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSpineTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d');
  // Нейтральная светлая база, чтобы умножалась на цвет экземпляра InstancedMesh
  const grad = ctx.createLinearGradient(0, 0, 64, 0);
  grad.addColorStop(0, '#9a9387');
  grad.addColorStop(0.22, '#e8e0d2');
  grad.addColorStop(0.5, '#f6efe4');
  grad.addColorStop(0.78, '#dcd2c2');
  grad.addColorStop(1, '#8c8478');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  // Тонкие золотистые бинты переплёта
  const bands = [28, 42, 92, 168, 214, 228];
  for (const y of bands) {
    ctx.fillStyle = 'rgba(255, 225, 150, 0.42)';
    ctx.fillRect(4, y, 56, 4);
    ctx.fillStyle = 'rgba(40, 28, 16, 0.35)';
    ctx.fillRect(4, y + 4, 56, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlaqueTexture(romanLabel) {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 72;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b1610';
  ctx.fillRect(0, 0, 160, 72);
  ctx.strokeStyle = '#c8a45c';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, 150, 62);
  ctx.strokeStyle = 'rgba(200, 164, 92, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(10, 10, 140, 52);

  ctx.fillStyle = '#d9b86c';
  ctx.font = '600 38px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(romanLabel, 80, 38);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeArchSignTexture(text) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 56);
  ctx.fillStyle = 'rgba(200, 164, 92, 0.85)';
  ctx.font = '500 20px "IBM Plex Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 28);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorMosaicTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#241f19';
  ctx.fillRect(0, 0, 512, 512);

  const rnd = mulberry32(1948);
  // Лёгкая зернистость каменных плит
  for (let i = 0; i < 6500; i++) {
    const x = rnd() * 512;
    const y = rnd() * 512;
    const v = 26 + Math.floor(rnd() * 24);
    ctx.fillStyle = `rgba(${v + 8}, ${v + 4}, ${v - 2}, ${0.06 + rnd() * 0.1})`;
    ctx.fillRect(x, y, 2 + rnd() * 5, 2 + rnd() * 5);
  }

  // Шестиугольная каменная мозаика с тонкой латунной инкрустацией
  const r = 64;
  const h = r * Math.sqrt(3);
  ctx.lineWidth = 2;
  for (let row = -1; row < 512 / h + 2; row++) {
    for (let col = -1; col < 512 / (r * 1.5) + 2; col++) {
      const cx = col * r * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        const px = cx + Math.cos(ang) * r;
        const py = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.stroke();

      // Внутренняя латунная жилка
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        const px = cx + Math.cos(ang) * (r - 6);
        const py = cy + Math.sin(ang) * (r - 6);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(194, 158, 84, 0.24)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Крошечная латунная звезда-розетка в центре плиты
      ctx.fillStyle = 'rgba(200, 164, 92, 0.2)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.24, 0.24);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 228, 168, 0.92)');
  grad.addColorStop(0.28, 'rgba(240, 192, 104, 0.44)');
  grad.addColorStop(0.62, 'rgba(200, 148, 66, 0.12)');
  grad.addColorStop(1, 'rgba(200, 148, 66, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// --- Создание 3D-галереи ---

export function createGallery3D(containerEl, callbacks = {}) {
  if (!containerEl) return null;

  const {
    onSelectBook,
    onNavigate,
    onWalkHall,
    onHoverBook,
    onHoverInfo,
    onCameraRotate,
  } = callbacks;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch {
    containerEl.innerHTML =
      '<div class="gallery-fallback">WebGL недоступен в этом браузере. Используйте вкладку «Координаты» и интерактивную схему гексагона выше.</div>';
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  containerEl.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0a08);
  scene.fog = new THREE.FogExp2(0x0c0a08, 0.038);

  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 80);
  camera.rotation.order = 'YXZ';
  camera.position.set(0, 2.35, 0);

  // Освещение (калибровано под физическую шкалу Three.js r170)
  let baseLampIntensity = 34;

  const hemiLight = new THREE.HemisphereLight(0xf3dfb8, 0x241d15, 1.25);
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xd9c298, 0.6);
  scene.add(ambientLight);

  const centerLampLight = new THREE.PointLight(0xffcb78, baseLampIntensity, 28, 1.45);
  centerLampLight.position.set(0, 5.2, 0);
  scene.add(centerLampLight);

  const warmFillN = new THREE.PointLight(0xf0b868, 18, 22, 1.45);
  warmFillN.position.set(0, 4.3, -APOTHEM * 0.95);
  scene.add(warmFillN);

  const warmFillS = new THREE.PointLight(0xf0b868, 18, 22, 1.45);
  warmFillS.position.set(0, 4.3, APOTHEM * 0.95);
  scene.add(warmFillS);

  // Общие текстуры и материалы (переиспользуются во всех залах)
  const stoneTex = makeStoneTexture();
  const floorMosaicTex = makeFloorMosaicTexture();
  const woodTex = makeWoodTexture();
  const spineTex = makeSpineTexture();
  const glowTex = makeGlowTexture();

  const stoneMat = new THREE.MeshStandardMaterial({
    map: stoneTex,
    roughness: 0.92,
    metalness: 0.04,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMosaicTex,
    roughness: 0.78,
    metalness: 0.14,
  });

  const darkWallMat = new THREE.MeshStandardMaterial({
    color: 0x14110d,
    roughness: 0.95,
    metalness: 0.05,
  });

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    roughness: 0.72,
    metalness: 0.08,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29e54,
    roughness: 0.36,
    metalness: 0.76,
  });

  const bgBooksMatA = new THREE.MeshStandardMaterial({ color: 0x3b281c, roughness: 0.9 });
  const bgBooksMatB = new THREE.MeshStandardMaterial({ color: 0x2a241d, roughness: 0.9 });

  const lampGlassMat = new THREE.MeshBasicMaterial({
    color: 0xffd78e,
  });

  const glowSpriteMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffd280,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const lightConeMat = new THREE.MeshBasicMaterial({
    color: 0xffd280,
    transparent: true,
    opacity: 0.032,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const shaftMat = new THREE.MeshBasicMaterial({ color: 0x050403, side: THREE.BackSide });
  const stairStepGeo = new THREE.BoxGeometry(0.92, 0.06, 0.32);

  const bookMat = new THREE.MeshStandardMaterial({
    map: spineTex,
    roughness: 0.68,
    metalness: 0.12,
    color: 0xffffff,
  });

  // --- Строитель архитектурной оболочки одного гексагонального зала ---
  function buildHallShell(isMainHall) {
    const g = new THREE.Group();

    // Пол (кольцо с тёмной вентиляционной шахтой посередине)
    const floorShape = new THREE.Shape();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const vx = Math.cos(ang) * (SIDE + 0.06);
      const vy = Math.sin(ang) * (SIDE + 0.06);
      if (i === 0) floorShape.moveTo(vx, vy);
      else floorShape.lineTo(vx, vy);
    }
    floorShape.closePath();

    const shaftHole = new THREE.Path();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const vx = Math.cos(ang) * 1.15;
      const vy = Math.sin(ang) * 1.15;
      if (i === 0) shaftHole.moveTo(vx, vy);
      else shaftHole.lineTo(vx, vy);
    }
    shaftHole.closePath();
    floorShape.holes.push(shaftHole);

    const floorGeo = new THREE.ShapeGeometry(floorShape);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    g.add(floorMesh);

    // Потолок (зеркальное кольцо, чтобы видеть уходящую вверх шахту)
    const ceilMesh = new THREE.Mesh(floorGeo, darkWallMat);
    ceilMesh.rotation.x = Math.PI / 2;
    ceilMesh.position.y = HALL_HEIGHT;
    g.add(ceilMesh);

    // Глубина центральной шахты (строго ниже пола и выше потолка, не перекрывая зал)
    const shaftGeo = new THREE.CylinderGeometry(1.16, 1.16, 10, 6, 1, true);

    const lowerShaft = new THREE.Mesh(shaftGeo, shaftMat);
    lowerShaft.rotation.y = Math.PI / 6;
    lowerShaft.position.y = -5;
    g.add(lowerShaft);

    const upperShaft = new THREE.Mesh(shaftGeo, shaftMat);
    upperShaft.rotation.y = Math.PI / 6;
    upperShaft.position.y = HALL_HEIGHT + 5;
    g.add(upperShaft);

    // Винтовая лестница в пролётах шахты (видна над головой и под перилами в главном зале)
    if (isMainHall) {
      const colGeo = new THREE.CylinderGeometry(0.11, 0.11, 6.4, 8);
      for (const [startY, dirY] of [[-0.2, -1], [HALL_HEIGHT + 0.2, 1]]) {
        const col = new THREE.Mesh(colGeo, brassMat);
        col.position.y = startY + dirY * 3.1;
        g.add(col);

        const steps = 16;
        for (let s = 0; s < steps; s++) {
          const ang = s * 0.42 * dirY;
          const step = new THREE.Mesh(stairStepGeo, s % 2 === 0 ? woodMat : stoneMat);
          step.position.set(Math.cos(ang) * 0.56, startY + dirY * (s * 0.36), Math.sin(ang) * 0.56);
          step.rotation.y = -ang;
          g.add(step);
        }
      }
    }

    // Латунный бортик вокруг центральной шахты
    const railRing = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.035, 8, 6), brassMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = 0.92;
    g.add(railRing);

    const curbRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.06, 6, 6), stoneMat);
    curbRing.rotation.x = Math.PI / 2;
    curbRing.position.y = 0.05;
    g.add(curbRing);

    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.92, 6), brassMat);
      post.position.set(Math.cos(ang) * 1.18, 0.46, Math.sin(ang) * 1.18);
      g.add(post);
    }

    // 6 угловых пилястр
    const pilasterGeo = new THREE.BoxGeometry(0.38, HALL_HEIGHT, 0.38);
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const p = new THREE.Mesh(pilasterGeo, stoneMat);
      p.position.set(Math.cos(ang) * (SIDE - 0.08), HALL_HEIGHT / 2, Math.sin(ang) * (SIDE - 0.08));
      p.rotation.y = -ang;
      g.add(p);
    }

    // 2 арочных вестибюля (Север -Z, Юг +Z)
    for (const dir of [-1, 1]) {
      const archG = new THREE.Group();
      archG.position.set(0, 0, dir * APOTHEM);
      if (dir === 1) archG.rotation.y = Math.PI;

      // Боковые стены вокруг арки
      const pillarW = (SIDE - 3.0) / 2;
      for (const sx of [-1, 1]) {
        const jamb = new THREE.Mesh(new THREE.BoxGeometry(pillarW, HALL_HEIGHT, 0.52), stoneMat);
        jamb.position.set(sx * (1.5 + pillarW / 2), HALL_HEIGHT / 2, 0);
        archG.add(jamb);
      }

      // Перемычка над аркой
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.35, 0.52), stoneMat);
      lintel.position.set(0, HALL_HEIGHT - 1.175, 0);
      archG.add(lintel);

      // Латунная дуга арки и замковый камень
      const archRim = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.055, 8, 28, Math.PI), brassMat);
      archRim.position.set(0, 3.55, 0.24);
      archG.add(archRim);

      const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.62), stoneMat);
      keystone.position.set(0, 5.06, 0.04);
      archG.add(keystone);

      const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 6), brassMat);
      medallion.rotation.x = Math.PI / 2;
      medallion.position.set(0, 5.06, 0.34);
      archG.add(medallion);

      // Колонны-стойки под аркой
      for (const sx of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.55, 8), brassMat);
        col.position.set(sx * 1.5, 1.775, 0.24);
        archG.add(col);
      }

      // Указатель на арке только в главном зале
      if (isMainHall) {
        const signTex = makeArchSignTexture(dir === -1 ? '↑ СЕВЕРНЫЙ ЗАЛ' : '↓ ЮЖНЫЙ ЗАЛ');
        const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true });
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.5), signMat);
        sign.position.set(0, 5.62, 0.29);
        archG.add(sign);
      }

      g.add(archG);
    }

    // 4 книжные стены (полки + задняя стенка + таблички)
    const shelfYs = [0.85, 1.85, 2.85, 3.85, 4.85];
    for (const def of WALL_DEFS) {
      const wg = new THREE.Group();
      wg.position.set(def.nx * APOTHEM, 0, def.nz * APOTHEM);
      wg.rotation.y = Math.atan2(-def.nx, -def.nz);

      const back = new THREE.Mesh(new THREE.BoxGeometry(SIDE + 0.06, HALL_HEIGHT, 0.14), darkWallMat);
      back.position.set(0, HALL_HEIGHT / 2, -0.18);
      wg.add(back);

      // Цоколь и карниз
      const baseBoard = new THREE.Mesh(new THREE.BoxGeometry(SIDE, 0.6, 0.48), woodMat);
      baseBoard.position.set(0, 0.3, 0.08);
      wg.add(baseBoard);

      const crown = new THREE.Mesh(new THREE.BoxGeometry(SIDE, 0.38, 0.54), woodMat);
      crown.position.set(0, 5.95, 0.12);
      wg.add(crown);

      for (let s = 0; s < SHELVES; s++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(SIDE - 0.18, 0.07, 0.46), woodMat);
        plank.position.set(0, shelfYs[s] - 0.035, 0.1);
        wg.add(plank);
      }
      // Верхняя полка
      const topPlank = new THREE.Mesh(new THREE.BoxGeometry(SIDE - 0.18, 0.07, 0.46), woodMat);
      topPlank.position.set(0, shelfYs[SHELVES - 1] + 0.92, 0.1);
      wg.add(topPlank);

      // Декоративные корешки-блоки в дальних (фоновых) залах (общие материалы)
      if (!isMainHall) {
        for (let s = 0; s < SHELVES; s++) {
          const fakeRow = new THREE.Mesh(
            new THREE.BoxGeometry(SIDE - 0.65, 0.62, 0.24),
            s % 2 === 0 ? bgBooksMatA : bgBooksMatB
          );
          fakeRow.position.set(0, shelfYs[s] + 0.32, 0.04);
          wg.add(fakeRow);
        }
      } else {
        // Римская табличка стены (I..IV)
        const plaque = new THREE.Mesh(
          new THREE.PlaneGeometry(1.05, 0.47),
          new THREE.MeshBasicMaterial({ map: makePlaqueTexture(def.label) })
        );
        plaque.position.set(0, 6.45, 0.14);
        wg.add(plaque);
      }

      g.add(wg);
    }

    // Подвесные сферические лампы с мягкими световыми ореолами
    const lampCoords = [
      [0, 5.25, 0],
      [-2.1, 4.4, -2.1],
      [2.1, 4.4, 2.1],
    ];
    for (const [lx, ly, lz] of lampCoords) {
      if (!isMainHall && lx !== 0) continue;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, HALL_HEIGHT - ly, 6), brassMat);
      rod.position.set(lx, ly + (HALL_HEIGHT - ly) / 2, lz);
      g.add(rod);

      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.12, 8), brassMat);
      cap.position.set(lx, ly + 0.2, lz);
      g.add(cap);

      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), lampGlassMat);
      orb.position.set(lx, ly, lz);
      g.add(orb);

      const halo = new THREE.Sprite(glowSpriteMat);
      halo.position.set(lx, ly, lz);
      const haloScale = isMainHall ? (lx === 0 ? 1.65 : 1.35) : 1.15;
      halo.scale.set(haloScale, haloScale, 1);
      g.add(halo);
    }

    // Лёгкая конусная дымка света под центральной лампой главного зала
    if (isMainHall) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.65, 5.1, 24, 1, true), lightConeMat);
      cone.position.set(0, 2.7, 0);
      g.add(cone);
    }

    return g;
  }

  // Главный зал + соседние залы для бесконечной перспективы сквозь арки
  const mainHall = buildHallShell(true);
  scene.add(mainHall);

  const northHall = buildHallShell(false);
  northHall.position.z = -2 * APOTHEM;
  scene.add(northHall);

  const southHall = buildHallShell(false);
  southHall.position.z = 2 * APOTHEM;
  scene.add(southHall);

  const northFarHall = buildHallShell(false);
  northFarHall.position.z = -4 * APOTHEM;
  scene.add(northFarHall);

  const southFarHall = buildHallShell(false);
  southFarHall.position.z = 4 * APOTHEM;
  scene.add(southFarHall);

  // Невидимые кликабельные плоскости для арок (переход в Северный/Южный зал)
  const portalHitMat = new THREE.MeshBasicMaterial({
    color: 0xd9b86c,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const northPortal = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 4.9), portalHitMat.clone());
  northPortal.position.set(0, 2.5, -APOTHEM + 0.15);
  northPortal.userData = { portal: 'north' };
  scene.add(northPortal);

  const southPortal = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 4.9), portalHitMat.clone());
  southPortal.position.set(0, 2.5, APOTHEM - 0.15);
  southPortal.userData = { portal: 'south' };
  scene.add(southPortal);

  // --- InstancedMesh: 640 интерактивных книг в главном зале ---
  const bookGeo = new THREE.BoxGeometry(0.145, 0.72, 0.34);
  const bookMesh = new THREE.InstancedMesh(bookGeo, bookMat, TOTAL_BOOKS);
  bookMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bookMesh.frustumCulled = false;
  mainHall.add(bookMesh);

  // Массивы данных для книг
  const bookBaseColors = new Array(TOTAL_BOOKS);
  const bookScales = new Array(TOTAL_BOOKS);
  const bookPullCurrent = new Float32Array(TOTAL_BOOKS);
  const shelfYs = [0.85, 1.85, 2.85, 3.85, 4.85];
  const shelfWidth = SIDE - 0.72;
  const volStep = shelfWidth / VOLS_PER_SHELF;

  const dummy = new THREE.Object3D();
  const wallRotCache = WALL_DEFS.map((d) => ({
    x: d.nx * APOTHEM,
    z: d.nz * APOTHEM,
    ry: Math.atan2(-d.nx, -d.nz),
    inX: -d.nx,
    inZ: -d.nz,
  }));

  function updateBookInstanceMatrix(idx, pull = 0) {
    const { wall, shelf, vol } = indexToBook(idx);
    const wInfo = wallRotCache[wall - 1];
    const [sx, sy, sz] = bookScales[idx];

    const localX = -shelfWidth / 2 + (vol - 0.5) * volStep;
    const bookH = 0.72 * sy;
    const localY = shelfYs[shelf - 1] + bookH / 2 + 0.002;
    const localZ = 0.14 + pull;

    const cosR = Math.cos(wInfo.ry);
    const sinR = Math.sin(wInfo.ry);
    const wx = wInfo.x + localX * cosR + localZ * sinR;
    const wz = wInfo.z - localX * sinR + localZ * cosR;

    dummy.position.set(wx, localY, wz);
    dummy.rotation.set(0, wInfo.ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    bookMesh.setMatrixAt(idx, dummy.matrix);
  }

  let activeHex = 'borges';
  let activeBookIdx = bookIndex(1, 1, 1);
  let hoveredBookIdx = -1;
  let hoveredPortal = null;

  function applyBookColorsForHex(hex) {
    activeHex = String(hex || 'borges');
    const rnd = mulberry32(hashString(activeHex));
    for (let i = 0; i < TOTAL_BOOKS; i++) {
      const baseHex = BASE_LEATHER_PALETTE[Math.floor(rnd() * BASE_LEATHER_PALETTE.length)];
      const col = new THREE.Color(baseHex);
      // Лёгкая вариация оттенка
      col.offsetHSL((rnd() - 0.5) * 0.04, (rnd() - 0.5) * 0.08, (rnd() - 0.5) * 0.08);
      bookBaseColors[i] = col;

      const sx = 0.88 + rnd() * 0.18;
      const sy = 0.82 + rnd() * 0.24;
      const sz = 0.88 + rnd() * 0.2;
      bookScales[i] = [sx, sy, sz];

      bookMesh.setColorAt(i, i === activeBookIdx ? HIGHLIGHT_COLOR : col);
      updateBookInstanceMatrix(i, bookPullCurrent[i]);
    }
    bookMesh.instanceMatrix.needsUpdate = true;
    bookMesh.computeBoundingSphere();
    if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
  }

  function refreshBookColor(idx) {
    if (idx < 0 || idx >= TOTAL_BOOKS) return;
    if (idx === activeBookIdx) {
      bookMesh.setColorAt(idx, HIGHLIGHT_COLOR);
    } else if (idx === hoveredBookIdx) {
      bookMesh.setColorAt(idx, HOVER_COLOR);
    } else {
      bookMesh.setColorAt(idx, bookBaseColors[idx]);
    }
    if (bookMesh.instanceColor) bookMesh.instanceColor.needsUpdate = true;
  }

  applyBookColorsForHex(activeHex);

  // --- Плавающие золотистые пылинки ---
  const dustCount = 140;
  const dustPos = new Float32Array(dustCount * 3);
  const dustSpeed = new Float32Array(dustCount);
  const dustRnd = mulberry32(410);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (dustRnd() - 0.5) * 9.5;
    dustPos[i * 3 + 1] = 0.5 + dustRnd() * 6.0;
    dustPos[i * 3 + 2] = (dustRnd() - 0.5) * 16.0;
    dustSpeed[i] = 0.08 + dustRnd() * 0.16;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xe6c882,
    size: 0.045,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  // --- Состояние камеры, управление и анимации ---
  let camYaw = WALL_DEFS[0].yaw;
  let camPitch = 0.03;
  let targetYaw = camYaw;
  let targetPitch = camPitch;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragLastX = 0;
  let dragLastY = 0;
  let dragMoved = 0;

  let flight = null;
  let isPaused = false;
  let isVisible = true;
  let rafId = 0;
  const clock = new THREE.Clock();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  function setPointerFromEvent(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  const MAX_PICK_DISTANCE = 18;

  function pickBookAtEvent(e) {
    setPointerFromEvent(e);
    camera.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const bookHits = raycaster.intersectObject(bookMesh, false);
    if (bookHits.length > 0 && bookHits[0].distance < MAX_PICK_DISTANCE) {
      return bookHits[0].instanceId;
    }
    return -1;
  }

  let inputBlocked = false;
  let lastReportedYaw = NaN;

  function emitHoverClear() {
    onHoverBook?.(null);
    onHoverInfo?.(null);
  }

  function updateHover(e) {
    if (isDragging || flight || inputBlocked) return;
    const nextBook = pickBookAtEvent(e);
    let nextPortal = null;
    if (nextBook < 0) {
      const portalHits = raycaster.intersectObjects([northPortal, southPortal], false);
      if (portalHits.length > 0 && portalHits[0].distance < MAX_PICK_DISTANCE) {
        nextPortal = portalHits[0].object;
      }
    }

    if (nextBook !== hoveredBookIdx) {
      const prev = hoveredBookIdx;
      hoveredBookIdx = nextBook;
      refreshBookColor(prev);
      refreshBookColor(hoveredBookIdx);
      onHoverBook?.(hoveredBookIdx >= 0 ? indexToBook(hoveredBookIdx) : null);
    }

    if (nextPortal !== hoveredPortal) {
      if (hoveredPortal) hoveredPortal.material.opacity = 0;
      hoveredPortal = nextPortal;
      if (hoveredPortal) hoveredPortal.material.opacity = 0.08;
    }

    if (hoveredBookIdx >= 0) {
      onHoverInfo?.({
        type: 'book',
        ...indexToBook(hoveredBookIdx),
        clientX: e.clientX,
        clientY: e.clientY,
      });
    } else if (hoveredPortal) {
      onHoverInfo?.({
        type: 'portal',
        direction: hoveredPortal.userData.portal,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    } else {
      onHoverInfo?.(null);
    }

    renderer.domElement.style.cursor =
      hoveredBookIdx >= 0 || hoveredPortal ? 'pointer' : 'grab';
  }

  const dom = renderer.domElement;
  let isPointerDown = false;
  let didDrag = false;
  let dragButton = 0;
  let downBookIdx = -1;
  dom.style.cursor = 'grab';
  dom.style.touchAction = 'pan-y';

  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  dom.addEventListener('pointerdown', (e) => {
    if (inputBlocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    isPointerDown = true;
    didDrag = false;
    isDragging = false;
    dragButton = e.button;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragLastX = e.clientX;
    dragLastY = e.clientY;
    dragMoved = 0;
    if (e.button === 0 && !flight) {
      downBookIdx = pickBookAtEvent(e);
      if (downBookIdx < 0 && hoveredBookIdx >= 0) {
        downBookIdx = hoveredBookIdx;
      }
    } else {
      downBookIdx = -1;
    }
    dom.setPointerCapture?.(e.pointerId);
  });

  dom.addEventListener('pointermove', (e) => {
    if (inputBlocked) return;
    if (isPointerDown) {
      const dx = e.clientX - dragLastX;
      const dy = e.clientY - dragLastY;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      const distFromStart = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
      const deadzone = dragButton === 2 ? 3 : 7;
      if (!didDrag && distFromStart > deadzone) {
        didDrag = true;
        isDragging = true;
        dom.style.cursor = 'grabbing';
        onHoverInfo?.(null);
      }
      if (isDragging) {
        dragMoved += Math.abs(dx) + Math.abs(dy);
        // Камера как в WoW / Ведьмаке: мышь вправо -> взгляд вправо, вверх -> вверх
        targetYaw -= dx * 0.0046;
        targetPitch = Math.max(-0.55, Math.min(0.62, targetPitch - dy * 0.0038));
      }
      return;
    }
    updateHover(e);
  });

  dom.addEventListener('pointerup', (e) => {
    if (!isPointerDown) return;
    const wasDrag = didDrag;
    const btn = dragButton;
    const fallbackIdx = downBookIdx;
    isPointerDown = false;
    isDragging = false;
    didDrag = false;
    downBookIdx = -1;
    dom.style.cursor = hoveredBookIdx >= 0 || hoveredPortal ? 'pointer' : 'grab';
    dom.releasePointerCapture?.(e.pointerId);

    // Если это клик ЛКМ (не перетаскивание и не ПКМ) — открываем книгу или арку
    if (btn === 0 && !wasDrag && !flight && !inputBlocked) {
      let idx = pickBookAtEvent(e);
      if (idx < 0) idx = fallbackIdx;
      if (idx >= 0) {
        const info = indexToBook(idx);
        const prev = activeBookIdx;
        activeBookIdx = idx;
        refreshBookColor(prev);
        refreshBookColor(activeBookIdx);
        bookPullCurrent[idx] = Math.max(bookPullCurrent[idx], 0.14);
        updateBookInstanceMatrix(idx, bookPullCurrent[idx]);
        bookMesh.instanceMatrix.needsUpdate = true;
        onHoverInfo?.(null);
        onSelectBook?.(info);
        return;
      }
      setPointerFromEvent(e);
      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointer, camera);
      const portalHits = raycaster.intersectObjects([northPortal, southPortal], false);
      if (portalHits.length > 0 && portalHits[0].distance < MAX_PICK_DISTANCE) {
        onHoverInfo?.(null);
        onNavigate?.(portalHits[0].object.userData.portal);
      }
    }
  });

  dom.addEventListener('pointercancel', (e) => {
    isPointerDown = false;
    isDragging = false;
    didDrag = false;
    downBookIdx = -1;
    dom.style.cursor = 'grab';
    dom.releasePointerCapture?.(e.pointerId);
    onHoverInfo?.(null);
  });

  dom.addEventListener('pointerleave', () => {
    if (hoveredBookIdx >= 0) {
      const prev = hoveredBookIdx;
      hoveredBookIdx = -1;
      refreshBookColor(prev);
    }
    if (hoveredPortal) {
      hoveredPortal.material.opacity = 0;
      hoveredPortal = null;
    }
    emitHoverClear();
  });

  // --- Клавиатурное перемещение (WASD / ЦФЫВ + Q/E обзор + Shift/Ctrl этажи) ---
  const pressedKeys = new Set();
  const WALK_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD']);
  const TURN_CODES = new Set(['KeyQ', 'KeyE']);
  const WALK_SPEED = 4.4;
  const TURN_SPEED = 1.85;
  let ctrlLeftDown = false;
  let ctrlComboUsed = false;
  let velX = 0;
  let velZ = 0;
  let walkPhase = 0;
  let walkBobOffset = 0;

  function isEditableTarget(target) {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  function clearPressedKeys() {
    pressedKeys.clear();
    ctrlLeftDown = false;
    ctrlComboUsed = false;
  }

  function handleKeyDown(e) {
    if (isPaused || !isVisible || inputBlocked || isEditableTarget(e.target)) return;

    if (e.code === 'ControlLeft') {
      if (!e.repeat) {
        ctrlLeftDown = true;
        ctrlComboUsed = false;
      }
      return;
    }

    if (ctrlLeftDown) {
      ctrlComboUsed = true;
    }

    if (e.code === 'ShiftLeft') {
      if (!e.repeat && !flight && !e.ctrlKey && !e.metaKey && !e.altKey) {
        onNavigate?.('up');
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (WALK_CODES.has(e.code) || TURN_CODES.has(e.code)) {
      pressedKeys.add(e.code);
    }
  }

  function handleKeyUp(e) {
    if (WALK_CODES.has(e.code) || TURN_CODES.has(e.code)) {
      pressedKeys.delete(e.code);
    }

    if (e.code === 'ControlLeft') {
      if (ctrlLeftDown && !ctrlComboUsed && !flight && !isPaused && isVisible && !inputBlocked && !isEditableTarget(e.target)) {
        onNavigate?.('down');
      }
      ctrlLeftDown = false;
      ctrlComboUsed = false;
    }
  }

  function handleVisibilityChange() {
    if (document.hidden) clearPressedKeys();
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', clearPressedKeys);
  document.addEventListener('visibilitychange', handleVisibilityChange);

  // --- Перелёты и фокус ---
  let midpointTimer = null;
  let endTimer = null;

  function clearFlightTimers() {
    if (midpointTimer !== null) {
      window.clearTimeout(midpointTimer);
      midpointTimer = null;
    }
    if (endTimer !== null) {
      window.clearTimeout(endTimer);
      endTimer = null;
    }
  }

  function finishFlight() {
    if (!flight) return;
    const f = flight;
    clearFlightTimers();
    if (!f.midpointDone) {
      f.midpointDone = true;
      if (f.newHex) applyBookColorsForHex(f.newHex);
      f.onMidpoint?.();
    }
    camera.position.set(0, 2.35, 0);
    velX = 0;
    velZ = 0;
    walkBobOffset = 0;
    camYaw = f.endYaw;
    targetYaw = camYaw;
    if (f.targetPitch !== undefined) {
      camPitch = f.targetPitch;
      targetPitch = camPitch;
    }
    flight = null;
    renderer.render(scene, camera);
  }

  function startFlight(opts) {
    clearFlightTimers();
    velX = 0;
    velZ = 0;
    walkBobOffset = 0;
    const f = {
      ...opts,
      startX: camera.position.x,
      startTime: performance.now(),
      midpointDone: false,
    };
    flight = f;

    // Страховочные таймеры гарантируют смену адреса даже при троттлинге rAF / медленном SwiftShader
    midpointTimer = window.setTimeout(() => {
      if (flight !== f || f.midpointDone) return;
      f.midpointDone = true;
      if (f.newHex) applyBookColorsForHex(f.newHex);
      f.onMidpoint?.();
    }, Math.round(f.duration * 520));

    endTimer = window.setTimeout(() => {
      if (flight === f) finishFlight();
    }, Math.round(f.duration * 1150));
  }

  function flyToDirection(direction, newHex, onMidpoint) {
    if (flight) return false;
    const isHorizontal = direction === 'north' || direction === 'south';
    const isUp = direction === 'up';
    const startYaw = camYaw;
    const faceYaw = direction === 'north' ? 0 : direction === 'south' ? Math.PI : startYaw + (isUp ? 0.72 : -0.72);

    startFlight({
      type: direction,
      duration: isHorizontal ? 0.92 : 1.05,
      startYaw,
      endYaw: startYaw + shortestAngleDiff(startYaw, faceYaw),
      startY: camera.position.y,
      startZ: camera.position.z,
      newHex,
      onMidpoint,
    });
    return true;
  }

  function flyToSearchTarget({ hex, wall, shelf, vol }) {
    const targetWall = WALL_DEFS[Math.max(0, Math.min(3, (wall || 1) - 1))];
    const prevIdx = activeBookIdx;
    activeBookIdx = bookIndex(wall || 1, shelf || 1, vol || 1);
    refreshBookColor(prevIdx);

    startFlight({
      type: 'search',
      duration: 1.25,
      startYaw: camYaw,
      endYaw: camYaw + shortestAngleDiff(camYaw, targetWall.yaw),
      startY: camera.position.y,
      startZ: 0,
      newHex: hex,
      targetPitch: Math.max(-0.18, Math.min(0.26, ((shelf || 3) - 2.6) * 0.11)),
      onMidpoint: () => {
        applyBookColorsForHex(hex);
      },
    });
  }

  function focusAddress({ hex, wall, shelf, vol }, { animate = true } = {}) {
    const prevIdx = activeBookIdx;
    activeBookIdx = bookIndex(wall || 1, shelf || 1, vol || 1);
    if (hex && hex !== activeHex) {
      applyBookColorsForHex(hex);
    } else {
      refreshBookColor(prevIdx);
      refreshBookColor(activeBookIdx);
    }

    const wDef = WALL_DEFS[Math.max(0, Math.min(3, (wall || 1) - 1))];
    if (animate && !flight) {
      targetYaw = camYaw + shortestAngleDiff(camYaw, wDef.yaw);
      targetPitch = Math.max(-0.16, Math.min(0.24, ((shelf || 2) - 2.5) * 0.08));
    } else if (!flight) {
      camYaw = wDef.yaw;
      targetYaw = wDef.yaw;
    }
  }

  function lookAtWall(wallNum) {
    const wDef = WALL_DEFS[Math.max(0, Math.min(3, (wallNum || 1) - 1))];
    targetYaw = camYaw + shortestAngleDiff(camYaw, wDef.yaw);
    targetPitch = 0.04;
  }

  function setHexVisual(hex) {
    if (hex && hex !== activeHex) {
      applyBookColorsForHex(hex);
    }
  }

  function setTheme(theme) {
    if (theme === 'light') {
      baseLampIntensity = 20;
      scene.background.setHex(0xd8ceb8);
      scene.fog.color.setHex(0xd8ceb8);
      scene.fog.density = 0.032;
      hemiLight.color.setHex(0xfff4df);
      hemiLight.groundColor.setHex(0x8e795c);
      hemiLight.intensity = 1.85;
      ambientLight.intensity = 0.95;
      centerLampLight.intensity = baseLampIntensity;
      warmFillN.intensity = 12;
      warmFillS.intensity = 12;
      dustMat.color.setHex(0x8c6828);
      dustMat.opacity = 0.4;
      glowSpriteMat.opacity = 0.34;
      lightConeMat.opacity = 0.014;
      renderer.toneMappingExposure = 1.08;
    } else {
      baseLampIntensity = 34;
      scene.background.setHex(0x0c0a08);
      scene.fog.color.setHex(0x0c0a08);
      scene.fog.density = 0.038;
      hemiLight.color.setHex(0xf3dfb8);
      hemiLight.groundColor.setHex(0x241d15);
      hemiLight.intensity = 1.25;
      ambientLight.intensity = 0.6;
      centerLampLight.intensity = baseLampIntensity;
      warmFillN.intensity = 18;
      warmFillS.intensity = 18;
      dustMat.color.setHex(0xe6c882);
      dustMat.opacity = 0.55;
      glowSpriteMat.opacity = 0.72;
      lightConeMat.opacity = 0.032;
      renderer.toneMappingExposure = 1.25;
    }
    renderer.render(scene, camera);
  }

  // --- Размеры и видимость ---
  function resize() {
    const w = containerEl.clientWidth;
    const h = containerEl.clientHeight;
    if (w <= 0 || h <= 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(containerEl);
  resize();
  camera.rotation.y = camYaw;
  camera.rotation.x = camPitch;
  lastReportedYaw = camYaw;
  onCameraRotate?.(camYaw);
  renderer.render(scene, camera);

  const io = new IntersectionObserver(
    (entries) => {
      isVisible = entries[0]?.isIntersecting ?? true;
      if (!isVisible) clearPressedKeys();
    },
    { threshold: 0.05 }
  );
  io.observe(containerEl);

  // --- Цикл рендера ---
  function animate() {
    rafId = requestAnimationFrame(animate);
    if (isPaused || !isVisible) return;

    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    const moveDt = Math.min(rawDt, 0.1);
    const time = clock.elapsedTime;

    // Лёгкое «дыхание» свечного света
    centerLampLight.intensity =
      baseLampIntensity +
      Math.sin(time * 2.1) * 1.4 +
      Math.sin(time * 5.3) * 0.45;

    // Движение пылинок
    const pAttr = dustGeo.getAttribute('position');
    for (let i = 0; i < dustCount; i++) {
      let y = pAttr.getY(i) + dustSpeed[i] * dt;
      if (y > 6.6) y = 0.5;
      pAttr.setY(i, y);
    }
    pAttr.needsUpdate = true;

    // Плавный полёт между залами или поиск по реальному времени
    if (flight) {
      const t = Math.min(1, (performance.now() - flight.startTime) / (flight.duration * 1000));
      const e = easeInOutCubic(t);

      if (flight.type === 'north' || flight.type === 'south') {
        const dirSign = flight.type === 'north' ? -1 : 1;
        camera.position.x = (flight.startX ?? 0) * (1 - e);
        camera.position.z = dirSign * e * (2 * APOTHEM);
        camera.position.y = flight.startY + Math.sin(t * Math.PI) * 0.18;
        camYaw = flight.startYaw + (flight.endYaw - flight.startYaw) * easeInOutCubic(Math.min(1, t * 1.3));
        camPitch += (0.02 - camPitch) * Math.min(1, dt * 5);
        if (!flight.midpointDone && t >= 0.5) {
          flight.midpointDone = true;
          applyBookColorsForHex(flight.newHex);
          flight.onMidpoint?.();
        }
      } else if (flight.type === 'up' || flight.type === 'down') {
        const dirSign = flight.type === 'up' ? 1 : -1;
        camera.position.x = (flight.startX ?? 0) * (1 - e);
        camera.position.y = 2.35 + (t < 0.5 ? dirSign * e * HALL_HEIGHT : dirSign * (e - 1) * HALL_HEIGHT);
        camera.position.z = Math.sin(t * Math.PI) * 0.45;
        camYaw = flight.startYaw + (flight.endYaw - flight.startYaw) * e;
        camPitch = dirSign * Math.sin(t * Math.PI) * 0.34;
        if (!flight.midpointDone && t >= 0.5) {
          flight.midpointDone = true;
          applyBookColorsForHex(flight.newHex);
          flight.onMidpoint?.();
        }
      } else if (flight.type === 'search') {
        if (t < 0.55) {
          const p = t / 0.55;
          camera.position.x = (flight.startX ?? 0) * (1 - easeInOutCubic(p));
          camera.position.z = -p * (2 * APOTHEM);
          camera.position.y = 2.35 + Math.sin(p * Math.PI) * 0.35;
        } else {
          if (!flight.midpointDone) {
            flight.midpointDone = true;
            flight.onMidpoint?.();
            camera.position.x = 0;
            camera.position.z = 0;
          }
          const p = easeInOutCubic((t - 0.55) / 0.45);
          camera.position.z = (1 - p) * 1.25;
          camYaw = flight.startYaw + (flight.endYaw - flight.startYaw) * p;
          camPitch += ((flight.targetPitch ?? 0.05) - camPitch) * Math.min(1, dt * 6);
        }
      }

      if (t >= 1) {
        finishFlight();
      }
    } else {
      // Поворот камеры Q/E (Й/У) как в играх
      const turnInput = (pressedKeys.has('KeyQ') ? 1 : 0) - (pressedKeys.has('KeyE') ? 1 : 0);
      if (turnInput !== 0) {
        targetYaw += turnInput * TURN_SPEED * moveDt;
      }

      // Отзывчивая камера при вращении мышью (как в играх) и мягкое затухание после отпускания
      const damp = 1 - Math.exp(-(isDragging ? 24 : 9.5) * dt);
      camYaw += (targetYaw - camYaw) * damp;
      camPitch += (targetPitch - camPitch) * damp;

      // Свободная ходьба WASD / ЦФЫВ
      const fwdInput = (pressedKeys.has('KeyW') ? 1 : 0) - (pressedKeys.has('KeyS') ? 1 : 0);
      const sideInput = (pressedKeys.has('KeyD') ? 1 : 0) - (pressedKeys.has('KeyA') ? 1 : 0);

      let wishX = 0;
      let wishZ = 0;
      if (fwdInput !== 0 || sideInput !== 0) {
        const fwdX = -Math.sin(camYaw);
        const fwdZ = -Math.cos(camYaw);
        const rightX = Math.cos(camYaw);
        const rightZ = -Math.sin(camYaw);
        wishX = fwdX * fwdInput + rightX * sideInput;
        wishZ = fwdZ * fwdInput + rightZ * sideInput;
        const len = Math.hypot(wishX, wishZ) || 1;
        wishX = (wishX / len) * WALK_SPEED;
        wishZ = (wishZ / len) * WALK_SPEED;
      }

      const velSmooth = 1 - Math.exp(-10 * moveDt);
      velX += (wishX - velX) * velSmooth;
      velZ += (wishZ - velZ) * velSmooth;

      const speed = Math.hypot(velX, velZ);
      if (speed > 0.02) {
        const prevZ = camera.position.z;
        let nx = camera.position.x + velX * moveDt;
        let nz = camera.position.z + velZ * moveDt;

        // Коллизия с 4 книжными стенами (не даём проходить сквозь полки)
        const maxBookDot = APOTHEM - 0.95;
        for (let i = 0; i < WALL_DEFS.length; i++) {
          const def = WALL_DEFS[i];
          const dot = nx * def.nx + nz * def.nz;
          if (dot > maxBookDot) {
            const push = dot - maxBookDot;
            nx -= def.nx * push;
            nz -= def.nz * push;
          }
        }

        // Коллизия со стойками северной/южной арок (проход шириной ~2.1 м по центру)
        const archThreshold = APOTHEM - 0.85;
        const archHalfWidth = 1.05;
        if (Math.abs(nz) > archThreshold && Math.abs(nx) > archHalfWidth) {
          if (Math.abs(prevZ) <= archThreshold) {
            nz = Math.sign(nz) * archThreshold;
          } else {
            nx = Math.sign(nx) * archHalfWidth;
          }
        }

        // Бесшовный переход через арку в соседний гексагон
        const portalLimit = APOTHEM + 0.25;
        if (nz < -portalLimit) {
          nz += 2 * APOTHEM;
          onWalkHall?.('north');
        } else if (nz > portalLimit) {
          nz -= 2 * APOTHEM;
          onWalkHall?.('south');
        }

        camera.position.x = nx;
        camera.position.z = nz;

        // Лёгкое покачивание шага
        walkPhase += speed * moveDt * 2.2;
        walkBobOffset = Math.sin(walkPhase) * 0.04 * Math.min(1, speed / 2);
      } else {
        velX = 0;
        velZ = 0;
        walkBobOffset += (0 - walkBobOffset) * Math.min(1, moveDt * 10);
      }
      camera.position.y = 2.35 + walkBobOffset;
    }

    camera.rotation.y = camYaw;
    camera.rotation.x = camPitch;

    if (Math.abs(camYaw - lastReportedYaw) > 0.005) {
      lastReportedYaw = camYaw;
      onCameraRotate?.(camYaw);
    }

    // Плавное выдвижение выбранной и наведённой книги
    let dirtyBooks = false;
    for (let i = 0; i < TOTAL_BOOKS; i++) {
      const targetPull = i === activeBookIdx ? 0.22 : i === hoveredBookIdx ? 0.14 : 0;
      const cur = bookPullCurrent[i];
      if (Math.abs(targetPull - cur) > 0.002) {
        bookPullCurrent[i] = cur + (targetPull - cur) * Math.min(1, dt * 11);
        updateBookInstanceMatrix(i, bookPullCurrent[i]);
        dirtyBooks = true;
      }
    }
    if (dirtyBooks) bookMesh.instanceMatrix.needsUpdate = true;

    renderer.render(scene, camera);
  }

  animate();

  return {
    flyToDirection,
    flyToSearchTarget,
    focusAddress,
    lookAtWall,
    setHexVisual,
    setTheme,
    setInputBlocked(val) {
      inputBlocked = Boolean(val);
      if (inputBlocked) {
        clearPressedKeys();
        isPointerDown = false;
        isDragging = false;
        didDrag = false;
        downBookIdx = -1;
        onHoverInfo?.(null);
      }
    },
    setPaused(val) {
      isPaused = Boolean(val);
      if (isPaused) clearPressedKeys();
    },
    resize,
    dispose() {
      clearFlightTimers();
      clearPressedKeys();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearPressedKeys);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      renderer.dispose();
    },
  };
}
