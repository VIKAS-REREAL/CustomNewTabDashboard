const $ = (id) => document.getElementById(id);
const { normalizeUrl, host, score } = Lib;
const ACCENTS = ['#a78bfa', '#22d3ee', '#4ade80', '#fbbf24', '#fb7185'];
const DEFAULTS = { accent: ACCENTS[0], pinSize: 'medium', clock12: false, weather: true, privateIcons: false, motionBackground: true, background: null };
const KEYS = [...Object.keys(DEFAULTS), 'pins', 'pinStats'];

let settings = { ...DEFAULTS }, pins = [], stats = {};
let activeGroup = 'All', editId = null, menuId = null;
let results = [], selected = 0, searchRun = 0, uploadedIcon = '';

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const newId = () => crypto.randomUUID();

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $('toast').classList.remove('show'), 2200);
}

async function save(patch) {
  try { await chrome.storage.local.set(patch); }
  catch { toast('Could not save. Storage is full, try a smaller image.'); }
}
const savePins = () => { render(); return save({ pins }); };

// Chrome answers with a grey globe for unknown sites. Remember what it looks like.
const faviconUrl = (url) => chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=64`);
const bytes = (url) => fetch(url).then((r) => r.arrayBuffer()).then((b) => new Uint8Array(b).join()).catch(() => '');
let globe;
const isGlobe = async (src) => (await bytes(src)) === (await (globe ||= bytes(faviconUrl('https://unknown.invalid/'))));
let faviconCache = {};
let faviconSaveTimer;
const FAVICON_CACHE_LIMIT = 4 * 1024 * 1024;
const faviconKey = (item) => {
  if (item.icon?.startsWith('data:')) return '';
  if (item.icon) return `custom:${item.icon}`;
  try { return `site:${new URL(item.url).origin}`; } catch { return `page:${item.url}`; }
};
function scheduleFaviconSave() {
  clearTimeout(faviconSaveTimer);
  faviconSaveTimer = setTimeout(async () => {
    const kept = {};
    let used = 0;
    for (const [key, value] of Object.entries(faviconCache).sort((a, b) => b[1].at - a[1].at)) {
      const size = value.data.length;
      if (used + size > FAVICON_CACHE_LIMIT) continue;
      kept[key] = value;
      used += size;
    }
    faviconCache = kept;
    try { await chrome.storage.local.set({ faviconCache }); } catch { /* keep extension usable if storage is full */ }
  }, 600);
}
async function cacheFavicon(src, key) {
  if (!src || src.startsWith('data:') || !key) return;
  try {
    const response = await fetch(src, { cache: 'force-cache', credentials: 'omit' });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return;
    const bitmap = await createImageBitmap(await response.blob());
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const scale = Math.min(64 / bitmap.width, 64 / bitmap.height);
    const width = bitmap.width * scale, height = bitmap.height * scale;
    canvas.getContext('2d').drawImage(bitmap, (64 - width) / 2, (64 - height) / 2, width, height);
    bitmap.close?.();
    faviconCache[key] = { data: canvas.toDataURL('image/png'), at: Date.now() };
    scheduleFaviconSave();
  } catch { /* CORS or unsupported icon: browser favicon cache remains available */ }
}

// ---- Icons: use the saved copy offline, then fetch and retain a sharp source ----
function icon(item) {
  const name = item.name || host(item.url) || '?';
  const box = el('span', { className: 'ico' });
  const domain = host(item.url);
  const isPublic = domain.includes('.') && !/^[\d.]+$/.test(domain) && !/\.(local|internal)$/.test(domain);
  const key = faviconKey(item);
  const sources = [];
  const cached = faviconCache[key]?.data;
  if (cached) sources.push([cached, 1]);
  if (item.icon) sources.push([item.icon, 1]);
  if (item.favicon) sources.push([item.favicon, 1]);
  if (isPublic && !settings.privateIcons) {
    sources.push([`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`, 32]);
    const origin = new URL(item.url).origin;
    for (const path of ['/apple-touch-icon.png', '/favicon.svg', '/favicon.ico']) sources.push([origin + path, 1]);
  }
  sources.push([faviconUrl(item.url), 1]);

  const img = el('img', { alt: '', draggable: false });
  let i = 0;
  const next = () => {
    if (i >= sources.length) {
      box.classList.add('letter');
      box.style.setProperty('--hue', [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0));
      box.replaceChildren(name[0].toUpperCase());
      return;
    }
    const [src, minWidth] = sources[i++];
    img.onload = async () => {
      if (img.naturalWidth < minWidth || (src.includes('/_favicon/') && await isGlobe(src))) return next();
      box.classList.remove('letter');
      if (src.startsWith('data:') && faviconCache[key]) {
        faviconCache[key].at = Date.now();
        scheduleFaviconSave();
      } else {
        void cacheFavicon(src, key);
      }
    };
    img.onerror = next;
    img.src = src;
  };
  box.append(img);
  next();
  return box;
}
// ---- Rendering ----
const groupNames = () => [...new Set(pins.map((p) => p.group).filter(Boolean))];

function track(pin) {
  const s = stats[pin.id] || { clicks: 0 };
  stats[pin.id] = { clicks: s.clicks + 1, lastUsed: Date.now() };
  save({ pinStats: stats });
}

const pill = document.createElement('i');
pill.id = 'pill';
let pillAt = null;
function movePill(animate) {
  const on = $('tabs').querySelector('button.on');
  if (!on || $('tabs').hidden) return;
  const to = { left: on.offsetLeft, top: on.offsetTop, width: on.offsetWidth, height: on.offsetHeight };
  Object.assign(pill.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  if (animate && pillAt && (pillAt.left !== to.left || pillAt.top !== to.top) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const left = Math.min(pillAt.left, to.left), top = Math.min(pillAt.top, to.top);
    const stretch = Math.max(pillAt.left + pillAt.width, to.left + to.width) - left;
    const tall = Math.max(pillAt.top + pillAt.height, to.top + to.height) - top;
    pill.animate([
      { left: `${pillAt.left}px`, top: `${pillAt.top}px`, width: `${pillAt.width}px`, height: `${pillAt.height}px` },
      { left: `${left}px`, top: `${top}px`, width: `${stretch}px`, height: `${tall}px`, transform: 'scaleY(.8)', offset: .45 },
      { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` },
    ], { duration: 420, easing: 'cubic-bezier(.3,.8,.3,1)' });
  }
  pillAt = to;
}

const tileCache = new Map();
let justDragged = false;

function tileFor(p) {
  const key = JSON.stringify([p.url, p.name, p.icon, p.favicon, settings.privateIcons]);
  let c = tileCache.get(p.id);
  if (c?.key === key) return c.a;
  const a = el('a', { href: p.url, className: 'pin new', draggable: false, title: p.name }, icon(p), el('span', { textContent: p.name }));
  a.dataset.id = p.id;
  a.addEventListener('animationend', () => a.classList.remove('new'), { once: true });
  a.ondragstart = (e) => e.preventDefault();
  a.onpointerdown = (e) => startDrag(e, a);
  a.onclick = (e) => {
    if (justDragged) return e.preventDefault();
    const pin = pins.find((x) => x.id === p.id);
    if (pin) track(pin);
  };
  a.oncontextmenu = (e) => {
    e.preventDefault();
    menuId = p.id;
    $('menu').hidden = false;
    $('menu').style.left = `${Math.min(e.clientX, innerWidth - $('menu').offsetWidth - 8)}px`;
    $('menu').style.top = `${Math.min(e.clientY, innerHeight - $('menu').offsetHeight - 8)}px`;
  };
  tileCache.set(p.id, { key, a });
  return a;
}

// Move tiles, then animate each from where it was to where it is now.
function glide(change) {
  const items = [...$('grid').querySelectorAll('.pin:not(.held)')];
  const before = new Map(items.map((n) => [n, n.getBoundingClientRect()]));
  change();
  for (const n of items) {
    const a = before.get(n), b = n.getBoundingClientRect();
    if (a.left !== b.left || a.top !== b.top) n.animate([{ translate: `${a.left - b.left}px ${a.top - b.top}px` }, { translate: '0 0' }], { duration: 320, easing: 'cubic-bezier(.3,1.25,.5,1)' });
  }
}

function startDrag(down, tile) {
  if (down.button !== 0 || down.pointerType === 'touch') return;
  const start = tile.getBoundingClientRect();
  const off = { x: down.clientX - start.left, y: down.clientY - start.top };
  let slot, lastX = down.clientX;

  const move = (e) => {
    if (!slot) {
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6) return;
      slot = el('div', { className: 'slot' });
      slot.style.height = `${start.height}px`;
      tile.before(slot);
      tile.classList.remove('new');
      tile.classList.add('held');
      tile.style.width = `${start.width}px`;
      tile.style.height = `${start.height}px`;
    }
    const lean = Math.max(-1, Math.min(1, (e.clientX - lastX) / 28));
    lastX = e.clientX;
    tile.style.left = `${e.clientX - off.x}px`;
    tile.style.top = `${e.clientY - off.y}px`;
    tile.style.transform = `rotate(${lean * 7}deg) scale(${1.1 + Math.abs(lean) * .08}, ${1.1 - Math.abs(lean) * .06})`;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    $('tabs').querySelector('.target')?.classList.remove('target');
    hit?.closest('#tabs button')?.classList.add('target');
    const target = hit?.closest('#grid .pin[data-id]');
    if (target && !(target.settling > performance.now())) {
      target.settling = performance.now() + 340;
      const kids = [...$('grid').children];
      glide(() => (kids.indexOf(slot) < kids.indexOf(target) ? target.after(slot) : target.before(slot)));
    }
  };

  const end = async (e) => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', end);
    removeEventListener('pointercancel', end);
    if (!slot) return;
    justDragged = true;
    setTimeout(() => { justDragged = false; }, 50);
    const tab = e.type === 'pointerup' && document.elementFromPoint(e.clientX, e.clientY)?.closest('#tabs button');
    const to = slot.getBoundingClientRect();
    await tile.animate([{ left: tile.style.left, top: tile.style.top, transform: tile.style.transform }, { left: `${to.left}px`, top: `${to.top}px`, transform: 'none' }], { duration: tab ? 0 : 240, easing: 'cubic-bezier(.3,1.3,.5,1)' }).finished;
    tile.classList.remove('held');
    tile.removeAttribute('style');
    slot.replaceWith(tile);
    if (tab) {
      const p = pins.find((x) => x.id === tile.dataset.id);
      p.group = tab.textContent === 'All' ? '' : tab.textContent;
      toast(p.group ? `Moved to ${p.group}` : 'Removed from group');
      return savePins();
    }
    // Write the new visible order back without disturbing hidden groups.
    const ids = [...$('grid').querySelectorAll('.pin[data-id]')].map((n) => n.dataset.id);
    const visible = new Set(ids), queue = ids.map((id) => pins.find((p) => p.id === id));
    pins = pins.map((p) => (visible.has(p.id) ? queue.shift() : p));
    save({ pins });
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', end);
  addEventListener('pointercancel', end);
}

function render() {
  const groups = groupNames();
  if (activeGroup !== 'All' && !groups.includes(activeGroup)) activeGroup = 'All';
  $('groups').replaceChildren(...groups.map((g) => el('option', { value: g })));

  $('tabs').hidden = !groups.length;
  $('tabs').replaceChildren(pill, ...['All', ...groups].map((g) => {
    const b = el('button', { textContent: g, className: g === activeGroup ? 'on' : '' });
    b.onclick = () => {
      activeGroup = g;
      render();
      const active = $('tabs').querySelector('button.on');
      if (active) $('tabs').scrollTo({ left: Math.max(0, active.offsetLeft - ($('tabs').clientWidth - active.offsetWidth) / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    };
    return b;
  }));

  movePill(true);

  const recent = pins.filter((p) => stats[p.id]).sort((a, b) => stats[b.id].lastUsed - stats[a.id].lastUsed).slice(0, 6);
  $('recent').hidden = !recent.length;
  $('recent').replaceChildren(...recent.map((p) => {
    const a = el('a', { href: p.url, title: p.name }, icon(p), el('span', { className: 'recent-name', textContent: p.name }));
    a.onclick = () => track(p);
    return a;
  }));

  const shown = pins.filter((p) => activeGroup === 'All' || p.group === activeGroup);
  const tiles = shown.map((p, i) => {
    const a = tileFor(p);
    a.style.setProperty('--i', Math.min(i, 30));
    return a;
  });
  const add = el('button', { className: 'pin add', onclick: () => openPin(null) }, el('b', { textContent: '+' }), el('span', { textContent: 'Add' }));
  $('grid').replaceChildren(...tiles, add);
}

// ---- Add and edit ----
function openPin(id) {
  editId = id;
  const p = pins.find((x) => x.id === id) || {};
  uploadedIcon = p.icon?.startsWith('data:') ? p.icon : '';
  $('pin-title').textContent = id ? 'Edit pin' : 'Add pin';
  $('p-url').value = p.url || '';
  $('p-name').value = p.name || '';
  $('p-group').value = p.group || (!id && activeGroup !== 'All' ? activeGroup : '');
  $('p-icon').value = uploadedIcon ? '' : p.icon || '';
  $('p-file').value = '';
  $('pin-dialog').returnValue = '';
  $('pin-dialog').showModal();
}

function shrink(file, max, type = 'image/png') {
  return createImageBitmap(file).then((bmp) => {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = el('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL(type, 0.75);
  });
}

$('p-file').onchange = async (e) => {
  if (!e.target.files[0]) return;
  try { uploadedIcon = await shrink(e.target.files[0], 128); $('p-icon').value = ''; }
  catch { toast('That image could not be read'); }
};

$('pin-dialog').onclose = () => {
  if ($('pin-dialog').returnValue !== 'save') return;
  const url = normalizeUrl($('p-url').value);
  if (!url) return toast('That address does not look right');
  const data = { url, name: $('p-name').value.trim() || host(url) || url, group: $('p-group').value.trim(), icon: $('p-icon').value.trim() || uploadedIcon };
  const p = pins.find((x) => x.id === editId);
  if (p) { Object.assign(p, data); delete p.favicon; }
  else pins.push({ id: newId(), ...data });
  savePins();
};

// ---- Bulk add ----
let bookmarks = [], ticked = new Set();

function listBookmarks() {
  const q = $('b-filter').value.trim();
  const have = new Set(pins.map((p) => normalizeUrl(p.url)));
  const found = bookmarks.filter((b) => !have.has(normalizeUrl(b.url)) && (!q || score(q, b))).slice(0, 100);
  $('b-list').replaceChildren(...found.map((b) => {
    const box = el('input', { type: 'checkbox', checked: ticked.has(b.url) });
    box.onchange = () => (box.checked ? ticked.add(b.url) : ticked.delete(b.url));
    return el('label', { className: 'check' }, box, b.name);
  }));
  if (!found.length) $('b-list').replaceChildren(el('label', { textContent: 'No new bookmarks found' }));
}

async function openBulk() {
  closeDrawer();
  ticked = new Set();
  $('b-text').value = $('b-filter').value = $('b-group').value = '';
  const all = [];
  const walk = (n) => { if (n.url && normalizeUrl(n.url)) all.push({ url: n.url, name: n.title || host(n.url) }); n.children?.forEach(walk); };
  (await chrome.bookmarks.getTree()).forEach(walk);
  bookmarks = all;
  listBookmarks();
  $('bulk-dialog').returnValue = '';
  $('bulk-dialog').showModal();
}
$('b-filter').oninput = listBookmarks;

$('bulk-dialog').onclose = () => {
  if ($('bulk-dialog').returnValue !== 'save') return;
  const have = new Set(pins.map((p) => normalizeUrl(p.url)));
  const group = $('b-group').value.trim();
  const pasted = $('b-text').value.split(/[\n,]+/).map((s) => ({ url: s, name: '' }));
  let added = 0;
  for (const item of [...pasted, ...bookmarks.filter((b) => ticked.has(b.url))]) {
    const url = normalizeUrl(item.url);
    if (!url || have.has(url)) continue;
    have.add(url);
    pins.push({ id: newId(), url, name: item.name || host(url), group });
    added++;
  }
  savePins();
  toast(`Added ${added} pin${added === 1 ? '' : 's'}`);
};

// ---- Search ----
function go(r, newTab) {
  if (r.pin) track(r.pin);
  if (newTab) window.open(r.url, '_blank', 'noopener'); else location.href = r.url;
}

async function search() {
  const run = ++searchRun;
  const q = $('q').value.trim();
  if (!q) { results = []; $('results').hidden = true; return; }

  const marks = [];
  for (const word of q.split(/\s+/)) {
    // Also try a shorter start of each word so typos still find bookmarks.
    marks.push(...await chrome.bookmarks.search(word.slice(0, Math.max(2, Math.ceil(word.length / 2)))));
  }
  if (run !== searchRun) return;

  const seen = new Set();
  const candidates = [
    ...pins.map((p) => ({ name: p.name, url: p.url, group: p.group, icon: p.icon, pin: p })),
    ...marks.filter((b) => b.url && normalizeUrl(b.url)).map((b) => ({ name: b.title || b.url, url: b.url })),
  ];
  results = candidates
    .map((c) => ({ ...c, s: score(q, c) * (c.pin ? 1.15 : 1) + (c.pin ? Math.min(stats[c.pin.id]?.clicks || 0, 10) : 0) }))
    .filter((c) => c.s > 0 && !seen.has(normalizeUrl(c.url)) && seen.add(normalizeUrl(c.url)))
    .sort((a, b) => b.s - a.s)
    .slice(0, 7);

  const direct = q.includes('.') && normalizeUrl(q);
  if (direct) results.unshift({ name: `Go to ${q}`, url: direct });
  const web = { name: `Search Google for “${q}”`, url: `https://www.google.com/search?q=${encodeURIComponent(q)}`, web: true };
  results.push(web);
  selected = 0;

  $('results').replaceChildren(...results.map((r, i) => {
    const li = el('li', {}, r.web ? '🔎' : icon(r), r.name, el('small', { textContent: r.web ? 'Shift + Enter' : host(r.url) }));
    li.onclick = (e) => go(r, e.ctrlKey || e.metaKey);
    li.onmouseenter = () => { selected = i; highlight(); };
    return li;
  }));
  $('results').hidden = false;
  highlight();
}
const highlight = () => [...$('results').children].forEach((li, i) => li.classList.toggle('on', i === selected));

$('q').oninput = search;
$('q').onkeydown = async (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (results.length) selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
    highlight();
  } else if (e.key === 'Enter' && $('q').value.trim()) {
    e.preventDefault();
    const newTab = e.ctrlKey || e.metaKey, web = e.shiftKey;
    await search(); // never open a stale result
    const r = web ? results.at(-1) : results[selected];
    if (r) go(r, newTab);
  } else if (e.key === 'Escape') {
    $('q').value = '';
    search();
    $('q').blur();
  }
};

document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const typing = e.target.matches('input, textarea, select');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('q').focus(); }
  else if (e.key === 'Escape') { closeDrawer(); $('menu').hidden = true; }
  else if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && e.key !== ' ') $('q').focus();
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search')) $('results').hidden = true;
  if (!e.target.closest('#menu')) $('menu').hidden = true;
});

$('menu').onclick = (e) => {
  const act = e.target.dataset.act, p = pins.find((x) => x.id === menuId);
  if (!act || !p) return;
  $('menu').hidden = true;
  if (act === 'new') go({ url: p.url, pin: p }, true);
  if (act === 'edit') openPin(p.id);
  if (act === 'remove' && confirm(`Remove ${p.name}?`)) { pins = pins.filter((x) => x !== p); savePins(); }
};

// ---- Settings ----
const openDrawer = () => { $('drawer').inert = false; $('drawer').classList.add('open'); };
const closeDrawer = () => { $('drawer').inert = true; $('drawer').classList.remove('open'); };
$('open-settings').onclick = openDrawer;
$('close-settings').onclick = closeDrawer;
$('s-bulk').onclick = openBulk;

function applySettings() {
  document.documentElement.style.setProperty('--accent', settings.accent);
  document.body.dataset.size = settings.pinSize;
  [...$('s-size').children].forEach((b) => b.classList.toggle('on', b.dataset.v === settings.pinSize));
  for (const [id, key] of [['s-clock12', 'clock12'], ['s-weather', 'weather'], ['s-private', 'privateIcons'], ['s-motion', 'motionBackground']]) $(id).checked = settings[key];
  document.body.classList.toggle('motion-off', !settings.motionBackground);
  window.Glass?.motion(settings.motionBackground);
  const bg = settings.background;
  $('bg').style.backgroundImage = bg?.type === 'image' && bg.value ? `linear-gradient(#0008,#000a), url("${bg.value}")`
    : bg?.type?.startsWith('gradient') ? `linear-gradient(#0007,#0007), ${bg.value}` : '';
  $('bg').classList.toggle('plain', !!$('bg').style.backgroundImage || bg?.type === 'custom_color');
  $('bg').style.backgroundColor = bg?.type === 'custom_color' ? bg.value : '';
  window.Glass?.wallpaper(bg?.type === 'image' ? bg.value : '', settings.accent);
  [...$('accents').children].forEach((b) => b.classList.toggle('on', b.dataset.c === settings.accent));
  tick();
}

function set(key, value) {
  settings[key] = value;
  applySettings();
  save({ [key]: value });
}

$('accents').replaceChildren(...ACCENTS.map((c) => {
  const b = el('button', { type: 'button', ariaLabel: `Accent ${c}`, onclick: () => set('accent', c) });
  b.dataset.c = c;
  b.style.background = c;
  return b;
}));
$('s-size').onclick = (e) => { if (e.target.dataset.v) set('pinSize', e.target.dataset.v); };
$('s-clock12').onchange = (e) => set('clock12', e.target.checked);
$('s-weather').onchange = (e) => { set('weather', e.target.checked); weather(); };
$('s-private').onchange = (e) => { set('privateIcons', e.target.checked); render(); };
$('s-motion').onchange = (e) => set('motionBackground', e.target.checked);
$('s-icons').onclick = async () => {
  pins.forEach((p) => delete p.favicon);
  faviconCache = {};
  tileCache.clear();
  await chrome.storage.local.set({ faviconCache });
  savePins();
  toast('Icons refreshed and will be saved for offline use');
};
$('s-image').onchange = async (e) => {
  if (!e.target.files[0]) return;
  try { set('background', { type: 'image', value: await shrink(e.target.files[0], 1920, 'image/jpeg') }); }
  catch { toast('That image could not be read'); }
  e.target.value = '';
};
$('s-image-clear').onclick = () => set('background', null);

$('s-export').onclick = async () => {
  const data = await chrome.storage.local.get(KEYS);
  const href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  el('a', { href, download: 'homepage-backup.json' }).click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};
$('s-import').onchange = async (e) => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(data.pins)) throw new Error('no pins');
    const clean = data.pins.map((p) => ({ ...p, id: p.id || newId(), url: normalizeUrl(p.url), name: String(p.name || host(p.url)) })).filter((p) => p.url);
    if (!confirm(`Replace your ${pins.length} pins with ${clean.length} from this file?`)) return;
    const patch = Object.fromEntries(KEYS.filter((k) => k in data).map((k) => [k, data[k]]));
    await save({ ...patch, pins: clean });
    location.reload();
  } catch { toast('That is not a backup file'); }
  finally { e.target.value = ''; }
};
$('s-reset').onclick = async () => {
  if (!confirm('Delete all pins and settings? Export first if unsure.')) return;
  await chrome.storage.local.clear();
  location.reload();
};

// ---- Clock and weather ----
function tick() {
  const now = new Date();
  $('time').textContent = now.toLocaleTimeString('en-US', { hour: settings.clock12 ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: settings.clock12 ? 'h12' : 'h23' }).replace(/\s?[AP]M/, '');
  const h = now.getHours();
  const hello = h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
  $('date').textContent = `${hello} · ${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`;
}
setInterval(tick, 1000);

async function reversePlace(lat, lon, locationKey) {
  const { reverseGeoCache } = await chrome.storage.local.get('reverseGeoCache');
  if (reverseGeoCache?.key === locationKey && Date.now() - reverseGeoCache.at < 30 * 24 * 60 * 60 * 1000) return reverseGeoCache.place;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1`;
    const response = await fetch(url, { headers: { 'Accept-Language': 'en' }, cache: 'no-store' });
    if (!response.ok) throw new Error('Place lookup failed');
    const result = await response.json();
    const address = result.address || {};
    const place = address.city || address.town || address.village || address.municipality || address.city_district || address.suburb || address.county || 'Nearby';
    await chrome.storage.local.set({ reverseGeoCache: { key: locationKey, place, at: Date.now() } });
    return place;
  } catch { return 'Nearby'; }
}

async function weather() {
  $('weather').textContent = '';
  if (!settings.weather) return;
  const show = (d) => {
    if (!settings.weather) return;
    $('weather').textContent = ` · ${d.location} ${d.temp}°C`;
    $('weather').title = 'Local forecast by Open-Meteo · Place label © OpenStreetMap contributors';
  };
  const { weatherCache2: cached } = await chrome.storage.local.get('weatherCache2');
  if (!navigator.geolocation) {
    if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) show(cached);
    else $('weather').textContent = ' · Location unavailable';
    return;
  }
  $('weather').textContent = ' · Finding local weather…';
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    if (!settings.weather) return;
    const lat = coords.latitude.toFixed(3), lon = coords.longitude.toFixed(3);
    const locationKey = `${lat},${lon}`;
    if (cached?.locationKey === locationKey && Date.now() - cached.at < 30 * 60 * 1000) return show(cached);
    try {
      // Coordinates are rounded to roughly 100 m before leaving the device.
      const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m&timezone=auto`);
      if (!res.ok) throw new Error('Weather request failed');
      const data = await res.json();
      if (typeof data.current?.temperature_2m !== 'number') throw new Error('Weather unavailable');
      const place = await reversePlace(lat, lon, locationKey);
      const d = { at: Date.now(), temp: Math.round(data.current.temperature_2m), location: place, locationKey };
      await save({ weatherCache2: d });
      show(d);
    } catch {
      if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) show(cached);
      else $('weather').textContent = ' · Weather unavailable';
    }
  }, () => {
    if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) show(cached);
    else $('weather').textContent = ' · Allow location for local weather';
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5 * 60 * 1000 });
}

// ---- Liquid highlight follows the pointer ----
addEventListener('pointermove', (e) => {
  const t = e.target.closest?.('.pin, #recent a, .search');
  if (!t) return;
  const r = t.getBoundingClientRect();
  t.style.setProperty('--x', `${e.clientX - r.left}px`);
  t.style.setProperty('--y', `${e.clientY - r.top}px`);
});
addEventListener('resize', () => movePill(false));

// ---- Start ----
(async () => {
  const data = await chrome.storage.local.get([...KEYS, 'faviconCache']);
  for (const k of Object.keys(DEFAULTS)) if (data[k] !== undefined) settings[k] = data[k];
  faviconCache = data.faviconCache && typeof data.faviconCache === 'object'
    ? Object.fromEntries(Object.entries(data.faviconCache).filter(([, value]) => value && typeof value.data === 'string' && Number.isFinite(value.at)))
    : {};
  pins = Array.isArray(data.pins) ? data.pins : [];
  stats = data.pinStats || {};
  applySettings();
  render();
  weather();
})();
document.querySelectorAll('.cancel').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });
