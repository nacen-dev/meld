const MAX = 4096;               // max output side in px (mobile canvas safety)
const slots = [null, null];     // ImageBitmap per slot
const thumbUrls = [null, null]; // object URLs for thumbnails (revoked on replace)
let swapped = false;

const $ = id => document.getElementById(id);
const canvas = $('out');
const ctx = canvas.getContext('2d');

function setMsg(t) { $('msg').textContent = t || ''; }

async function loadFile(i, file) {
  if (!file || !file.type.startsWith('image/')) { setMsg('Please choose an image file.'); return; }
  setMsg('');
  let bmp;
  try {
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { bmp = await createImageBitmap(file); }
  } catch { setMsg('Could not read that image.'); return; }

  if (slots[i]) slots[i].close();
  slots[i] = bmp;
  if (thumbUrls[i]) URL.revokeObjectURL(thumbUrls[i]);
  thumbUrls[i] = URL.createObjectURL(file);

  const el = $(i === 0 ? 'slotA' : 'slotB');
  el.querySelector('img').src = thumbUrls[i];
  el.classList.add('has');
  draw();
}

['A', 'B'].forEach((L, i) => {
  const el = $('slot' + L);
  const input = el.querySelector('input');
  input.addEventListener('change', e => { loadFile(i, e.target.files[0]); input.value = ''; });
  el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('over');
    loadFile(i, e.dataTransfer.files[0]);
  });
});
// Stop the browser from opening a dropped file if it misses a slot.
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => e.preventDefault());

$('swap').addEventListener('click', () => {
  swapped = !swapped;
  $('slots').classList.toggle('swapped', swapped); // move the cards too
  draw();
});

// Per-photo size readout.
[0, 1].forEach(i => $('sc' + i).addEventListener('input', () => {
  $('sz' + i).textContent = $('sc' + i).value + '%';
}));

// Listen to both events: some browsers fire only 'change' for <select>.
['layout', 'gap', 'bg', 'fs', 'fc', 'cap0', 'cap1', 'sc0', 'sc1', 'outsize',
 'wmText', 'wmPos', 'wmSize', 'wmOpacity', 'wmColor'].forEach(id =>
  ['input', 'change'].forEach(ev => $(id).addEventListener(ev, draw)));

// Photos in output order (left/top first), with their caption and scale.
function items() {
  const order = swapped ? [1, 0] : [0, 1];
  return order
    .map(i => ({
      bmp: slots[i],
      cap: ($('cap' + i).value || '').trim(),
      scale: +$('sc' + i).value / 100,
    }))
    .filter(it => it.bmp);
}

function draw() {
  const list = items();
  $('dl').disabled = list.length === 0;

  if (list.length === 0) {
    canvas.width = 800; canvas.height = 450;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#f0f0f3'; ctx.fillRect(0, 0, 800, 450);
    ctx.fillStyle = '#888'; ctx.font = '28px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Add photos to start', 400, 225);
    drawWatermark(800, 450); // so typing a watermark shows before photos are added
    $('info').textContent = '';
    return;
  }

  const horizontal = $('layout').value === 'horizontal';
  const bg = $('bg').value, fc = $('fc').value;
  const gapPct = +$('gap').value / 100, fsPct = +$('fs').value / 100;
  const hasCap = list.some(it => it.cap);

  // Base size: shared height (horizontal) or shared width (vertical); each photo
  // is then scaled by its own Size slider.
  const ref = horizontal
    ? Math.max(...list.map(it => it.bmp.height))
    : Math.max(...list.map(it => it.bmp.width));
  const gap = ref * gapPct;
  const fs = Math.max(8, Math.round(ref * fsPct));
  const band = hasCap ? Math.round(fs * 2.4) : 0; // caption space under each photo

  // Layout in logical units; scaled to fit MAX at draw time.
  const cells = [];
  let W, H;
  if (horizontal) {
    // Photos side by side, vertically centred on a shared row; captions sit on one line below.
    const rowH = Math.max(...list.map(it => ref * it.scale));
    let x = 0;
    for (const it of list) {
      const h = ref * it.scale;
      const w = it.bmp.width * h / it.bmp.height;
      cells.push({ ...it, x, y: (rowH - h) / 2, w, h, capY: rowH + band / 2 });
      x += w + gap;
    }
    W = x - gap;
    H = rowH + band;
  } else {
    // Photos stacked, horizontally centred in a shared column; each caption sits under its photo.
    const colW = Math.max(...list.map(it => ref * it.scale));
    let y = 0;
    for (const it of list) {
      const w = ref * it.scale;
      const h = it.bmp.height * w / it.bmp.width;
      cells.push({ ...it, x: (colW - w) / 2, y, w, h, capY: y + h + band / 2 });
      y += h + band + gap;
    }
    W = colW;
    H = y - gap;
  }

  // Output size: 'auto' keeps the natural size (never above MAX); otherwise the longest side is set.
  const target = $('outsize').value;
  const longest = Math.max(W, H);
  const k = Math.min(MAX, target === 'auto' ? longest : +target) / longest;
  canvas.width = Math.max(1, Math.round(W * k));
  canvas.height = Math.max(1, Math.round(H * k));
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (const c of cells) {
    ctx.drawImage(c.bmp, c.x, c.y, c.w, c.h);
    if (c.cap) {
      ctx.fillStyle = fc;
      ctx.font = `${fs}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.cap, c.x + c.w / 2, c.capY, c.w);
    }
  }

  drawWatermark(W, H);

  $('info').textContent = `${canvas.width} × ${canvas.height} px`;
}

// Text watermark drawn in logical units on top of the finished layout (so it is exported too).
function drawWatermark(W, H) {
  const text = ($('wmText').value || '').trim();
  if (!text) return;

  const size = Math.max(12, Math.round(Math.min(W, H) * (+$('wmSize').value / 100)));
  const pad = Math.round(size * 0.6);
  ctx.save();
  ctx.font = `${size}px system-ui, sans-serif`;
  ctx.globalAlpha = +$('wmOpacity').value / 100;
  ctx.fillStyle = $('wmColor').value;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = size * 0.15;
  ctx.textBaseline = 'middle';

  const pos = $('wmPos').value;
  const left = pos.endsWith('l');
  const top = pos.startsWith('t');
  let x, y;
  if (pos === 'center') {
    ctx.textAlign = 'center';
    x = W / 2; y = H / 2;
  } else {
    ctx.textAlign = left ? 'left' : 'right';
    x = left ? pad : W - pad;
    y = top ? pad : H - pad;
  }
  ctx.fillText(text, x, y);
  ctx.restore();
}

$('dl').addEventListener('click', () => {
  const jpeg = $('fmt').value === 'jpeg';
  canvas.toBlob(blob => {
    if (!blob) { setMsg('Export failed.'); return; }
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const a = document.createElement('a');
    a.href = url;
    a.download = `meld-${stamp}.${jpeg ? 'jpg' : 'png'}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, jpeg ? 'image/jpeg' : 'image/png', +$('q').value / 100);
});

draw();
