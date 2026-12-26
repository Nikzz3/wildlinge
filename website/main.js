// Download links always point at the newest GitHub release ("releases/latest/download/<asset>"),
// so the page never needs a rebuild to serve a new version. version.json is written by CI.
const REPO = 'Nikzz3/wildlinge';
const GH = `https://github.com/${REPO}`;
const assetUrl = (asset) => `${GH}/releases/latest/download/${asset}`;

const OS = {
  windows: { label: 'Für Windows', asset: 'Wildlinge-windows-x64.zip' },
  mac: { label: 'Für macOS', asset: 'Wildlinge-macos-arm64.dmg' },
  linux: { label: 'Für Linux', asset: 'Wildlinge-linux-x64.AppImage' },
};

function detectOs() {
  const ua = `${navigator.userAgentData?.platform ?? ''} ${navigator.userAgent}`.toLowerCase();
  if (/android|iphone|ipad|ipod/.test(ua)) return null; // no desktop build to offer
  // Desktop-mode iPadOS presents itself as Macintosh. Keep the platform chooser.
  if (ua.includes('mac') && navigator.maxTouchPoints > 1) return null;
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac')) return 'mac';
  if (ua.includes('linux')) return 'linux';
  return null;
}

for (const a of document.querySelectorAll('[data-asset]')) a.href = assetUrl(a.dataset.asset);
for (const a of document.querySelectorAll('[data-releases]')) a.href = `${GH}/releases`;
for (const a of document.querySelectorAll('[data-repo]')) a.href = GH;

const os = detectOs();
if (os) {
  const primary = document.getElementById('primary-download');
  primary.href = assetUrl(OS[os].asset);
  document.getElementById('primary-label').textContent = OS[os].label;
  document.getElementById('primary-meta').innerHTML = 'Kostenlos spielen &nbsp;·&nbsp; <a href="#download">Alle Plattformen</a>';
  document.querySelector(`.platform[data-os="${os}"]`)?.classList.add('is-yours');
}

if (location.protocol === 'file:') {
  // Local files need an explicit index. A standalone source preview uses the game build.
  for (const link of document.querySelectorAll('a[href="play/"]')) {
    link.href = location.pathname.endsWith('/website/index.html') ? '../dist/index.html' : 'play/index.html';
  }
} else {
  fetch('version.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then(({ version }) => {
      for (const el of document.querySelectorAll('[data-version]')) el.textContent = `Version ${version}`;
    })
    .catch(() => {}); // Keep the generic label when version metadata is unavailable.
}

// The optional title music and starter cries share the game's Web Audio engine.
const sound = document.querySelector('.sound');
const audio = typeof createAudio === 'function' && window.AudioContext ? createAudio() : null;
if (audio) {
  sound.hidden = false;
  audio.setVolumes(0.36, 0.45);
  sound.addEventListener('click', () => {
    const on = !audio.currentMusic();
    audio.unlock();
    audio.playMusic(on ? 'title' : null);
    sound.setAttribute('aria-pressed', String(on));
    sound.querySelector('span').textContent = on ? 'Musik an' : 'Musik aus';
  });
}

const toggle = document.querySelector('.nav__toggle');
const nav = document.querySelector('.nav');
function setMenu(open) {
  nav.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) nav.querySelector('.nav__links a').focus({ preventScroll: true });
}
toggle.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
document.addEventListener('click', (event) => {
  if (!toggle.contains(event.target)) setMenu(false);
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    setMenu(false);
    toggle.focus();
  }
});

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sparks = document.querySelector('.sparks');
for (let i = 0; i < 44; i++) {
  const mote = document.createElement('i');
  mote.style.left = (i * 53 % 101) + '%';
  mote.style.top = (i * 17 % 37 + 58) + '%';
  mote.style.animationDelay = -(i * 1.63) + 's';
  sparks.append(mote);
}

const viewer = document.querySelector('.viewer');
const shots = [...document.querySelectorAll('.shot')];
let current;
function showShot(index) {
  current = (index + shots.length) % shots.length;
  const shot = shots[current];
  const img = shot.querySelector('img');
  const big = viewer.querySelector('img');
  big.src = img.src;
  big.alt = img.alt;
  document.getElementById('caption').textContent = shot.querySelector('figcaption').textContent;
}
shots.forEach((shot, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', shot.querySelector('figcaption').textContent + ' vergrößern');
  button.append(shot.querySelector('img'));
  shot.prepend(button);
  button.addEventListener('click', () => {
    showShot(index);
    viewer.showModal();
  });
});
const [prev, next, dismiss] = viewer.querySelectorAll('button');
prev.onclick = () => showShot(current - 1);
next.onclick = () => showShot(current + 1);
dismiss.onclick = () => viewer.close();
viewer.addEventListener('click', (event) => {
  if (event.target === viewer) viewer.close();
});
viewer.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft') prev.click();
  if (event.key === 'ArrowRight') next.click();
});

// Starter picker: a tiny nod to the lab scene, with a typewriter dialog box.
const dialog = document.getElementById('dialog-text');
let typing;
function say(text) {
  clearInterval(typing);
  if (reducedMotion.matches) {
    dialog.textContent = text;
    return;
  }
  let i = 0;
  dialog.textContent = '';
  typing = setInterval(() => {
    dialog.textContent = text.slice(0, ++i);
    if (i >= text.length) clearInterval(typing);
  }, 28);
}
for (const btn of document.querySelectorAll('.starter')) {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.starter').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    if (audio?.currentMusic()) audio.playCry(btn.dataset.species);
    say(`${btn.dataset.line} Du triffst ${btn.dataset.name} im Labor von Professorin Arven in Moosbach.`);
  });
}

// Lexikon: search by name/number/type and toggle type filters.
const dexQ = document.getElementById('dex-q');
const dexCards = [...document.querySelectorAll('#dex .mon')];
const dexBtns = [...document.querySelectorAll('.dex-filter__types button')];
const dexOn = new Set();
function filterDex() {
  const q = dexQ.value.trim().toLowerCase();
  const number = /^#?0*(\d+)$/.exec(q)?.[1];
  let n = 0;
  for (const c of dexCards) {
    const match = number ? c.dataset.q.startsWith(number + ' ') : c.dataset.q.includes(q);
    const show = match && (!dexOn.size || c.dataset.types.split(' ').some((t) => dexOn.has(t)));
    c.hidden = !show;
    if (show) n++;
  }
  for (const b of dexBtns) {
    b.classList.toggle('is-on', !dexOn.size || dexOn.has(b.dataset.t));
    b.setAttribute('aria-pressed', dexOn.has(b.dataset.t));
  }
  document.getElementById('dex-count').textContent = `${n} / ${dexCards.length}`;
}
dexQ.addEventListener('input', filterDex);
for (const b of dexBtns) {
  b.addEventListener('click', () => {
    if (dexOn.has(b.dataset.t)) dexOn.delete(b.dataset.t);
    else dexOn.add(b.dataset.t);
    filterDex();
  });
}
filterDex();
