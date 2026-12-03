import * as THREE from 'three';
import { rng, canvas, grainNoise, finish } from './textures.js';

// Blotchy multi-octave noise composited over whatever is already painted.
function clouds(ctx, w, h, rand, { octaves = 6, alpha = 0.5, mode = 'overlay', start = 3 } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = mode;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  let n = start, a = alpha;
  for (let o = 0; o < octaves; o++) {
    const [c, x] = canvas(n, n);
    const img = x.createImageData(n, n);
    for (let i = 0; i < n * n; i++) {
      const v = rand() * 255;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
      img.data[i * 4 + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    ctx.globalAlpha = a;
    // Overscan so the bilinear edge clamp never shows.
    ctx.drawImage(c, -w / n, -h / n, w + (2 * w) / n, h + (2 * h) / n);
    n *= 2;
    a *= 0.66;
  }
  ctx.restore();
}

function mirrored(t) {
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  return t;
}

function clamped(t) {
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Raw concrete. boards > 0 gives board-marked formwork (boards run along U);
// boards = 0 gives a smooth trowelled / polished slab.
export function concreteTexture({
  w = 2048, h = 2048, tone = '#a09d96', boards = 16, ties = true, seed = 5,
  stains = 1, pits = 1, repeat = [1, 1],
} = {}) {
  const [c, ctx] = canvas(w, h);
  const rand = rng(seed);
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, w, h);
  clouds(ctx, w, h, rand, { alpha: 0.42 });
  clouds(ctx, w, h, rand, { alpha: 0.2, mode: 'soft-light', start: 24, octaves: 4 });

  if (boards > 0) {
    const bh = h / boards;
    for (let i = 0; i < boards; i++) {
      const y = i * bh;
      // Each board took the pour slightly differently.
      const tint = rand();
      ctx.fillStyle = tint > 0.5 ? `rgba(255,255,255,${(tint - 0.5) * 0.16})` : `rgba(0,0,0,${(0.5 - tint) * 0.2})`;
      ctx.fillRect(0, y, w, bh);
      // Timber grain cast into the surface.
      for (let k = 0; k < 46; k++) {
        let gy = y + rand() * bh;
        ctx.strokeStyle = `rgba(${rand() > 0.55 ? '30,28,26' : '255,252,244'},${0.03 + rand() * 0.07})`;
        ctx.lineWidth = 0.6 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        for (let x = 0; x <= w; x += 96) {
          gy += (rand() - 0.5) * 3;
          ctx.lineTo(x, Math.min(y + bh - 1, Math.max(y + 1, gy)));
        }
        ctx.stroke();
      }
      // Joint: a dark gap with a pale fin of grout leaking through.
      ctx.fillStyle = `rgba(22,20,18,${0.35 + rand() * 0.3})`;
      ctx.fillRect(0, y - 1.5, w, 2.6);
      ctx.fillStyle = `rgba(255,252,246,${0.1 + rand() * 0.14})`;
      ctx.fillRect(0, y + 1.2, w, 1.6);
      // Butt joints between board lengths.
      for (let j = 0; j < 2; j++) {
        const bx = rand() * w;
        ctx.fillStyle = 'rgba(22,20,18,0.4)';
        ctx.fillRect(bx, y, 2, bh);
        ctx.fillStyle = 'rgba(255,252,246,0.12)';
        ctx.fillRect(bx + 2, y, 1.5, bh);
      }
    }
  } else {
    // Fine aggregate and trowel sweeps.
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '20,20,20'},${0.04 + rand() * 0.1})`;
      const s = 0.8 + rand() * 2.6;
      ctx.beginPath();
      ctx.arc(rand() * w, rand() * h, s, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 60; i++) {
      ctx.strokeStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '0,0,0'},${0.015 + rand() * 0.03})`;
      ctx.lineWidth = 20 + rand() * 90;
      ctx.beginPath();
      const x = rand() * w, y = rand() * h, r = 300 + rand() * 900, a = rand() * Math.PI * 2;
      ctx.arc(x, y, r, a, a + 0.5 + rand());
      ctx.stroke();
    }
  }

  // Bug holes left by trapped air.
  const nPits = Math.floor((1700 * pits * (w * h)) / (2048 * 2048));
  for (let i = 0; i < nPits; i++) {
    const x = rand() * w, y = rand() * h, r = 0.5 + rand() * rand() * 4.2;
    ctx.fillStyle = `rgba(18,17,16,${0.3 + rand() * 0.5})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + rand() * 0.5), rand() * 3, 0, Math.PI * 2);
    ctx.fill();
    if (r > 2) {
      ctx.fillStyle = 'rgba(255,255,250,0.18)';
      ctx.beginPath();
      ctx.arc(x + r * 0.35, y + r * 0.5, r * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (ties) {
    // Formwork panel seams and tie-rod holes on a regular grid.
    const cols = 3, rows = 4;
    for (let i = 0; i < cols; i++) {
      const x = (i / cols) * w + 2;
      ctx.fillStyle = 'rgba(20,18,16,0.3)';
      ctx.fillRect(x, 0, 2.5, h);
      ctx.fillStyle = 'rgba(255,255,250,0.1)';
      ctx.fillRect(x + 3, 0, 2, h);
    }
    for (let i = 0; i < cols * 2; i++) {
      for (let j = 0; j < rows; j++) {
        const x = ((i + 0.5) / (cols * 2)) * w, y = ((j + 0.5) / rows) * h, r = 13;
        if (rand() > 0.55) {
          // A rust weep below some of them.
          const sg = ctx.createLinearGradient(0, y, 0, y + 160 + rand() * 200);
          sg.addColorStop(0, `rgba(96,62,36,${0.1 + rand() * 0.12})`);
          sg.addColorStop(1, 'rgba(96,62,36,0)');
          ctx.fillStyle = sg;
          ctx.fillRect(x - 4 - rand() * 4, y + 6, 8 + rand() * 8, 360);
        }
        const g = ctx.createRadialGradient(x, y, 1, x, y, r);
        g.addColorStop(0, 'rgba(12,11,10,0.95)');
        g.addColorStop(0.62, 'rgba(30,28,26,0.85)');
        g.addColorStop(0.7, 'rgba(235,232,226,0.35)');
        g.addColorStop(1, 'rgba(235,232,226,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Water staining running down (V axis) and pale efflorescence.
  for (let i = 0; i < 46 * stains; i++) {
    const x = rand() * w, y = rand() * h * 0.6, len = 200 + rand() * 900, sw = 8 + rand() * 70;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    const col = rand() > 0.3 ? '28,27,26' : '245,243,236';
    g.addColorStop(0, `rgba(${col},0)`);
    g.addColorStop(0.15, `rgba(${col},${0.04 + rand() * 0.08})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, sw, len);
  }

  grainNoise(ctx, w, h, 12, rand);
  return mirrored(finish(c, { repeat }));
}

// ---------------------------------------------------------------- cyberpunk

export function cityWindowsTexture(seed = 1) {
  const W = 128, H = 512;
  const [c, ctx] = canvas(W, H);
  const rand = rng(seed);
  ctx.fillStyle = '#06090c';
  ctx.fillRect(0, 0, W, H);
  const cols = ['255,214,150', '170,235,255', '255,170,90', '230,240,255', '120,220,230'];
  for (let y = 4; y < H - 4; y += 8) {
    const floorLit = rand();
    for (let x = 4; x < W - 4; x += 8) {
      if (rand() > 0.16 + floorLit * 0.3) continue;
      ctx.fillStyle = `rgba(${cols[Math.floor(rand() * cols.length)]},${0.25 + rand() * 0.75})`;
      ctx.fillRect(x, y, 5, 3 + (rand() > 0.8 ? 2 : 0));
    }
  }
  return finish(c);
}

export function neonSignTexture(text, color = '#ff8a2a', {
  w = 512, h = 256, vertical = false, border = true,
  font = 'system-ui, "Yu Gothic", "Meiryo", sans-serif', bg = '#0a0806',
} = {}) {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = [...text];
  const size = vertical
    ? Math.min(w * 0.72, (h * 0.86) / chars.length)
    : Math.min(h * 0.6, (w * 0.86) / (chars.length * 0.95));
  ctx.font = `700 ${size}px ${font}`;
  const draw = () => {
    if (vertical) {
      chars.forEach((ch, i) => ctx.fillText(ch, w / 2, h * 0.07 + (i + 0.5) * ((h * 0.86) / chars.length)));
    } else {
      ctx.fillText(text, w / 2, h / 2 + size * 0.04);
    }
    if (border) {
      ctx.lineWidth = Math.max(3, size * 0.05);
      ctx.strokeRect(w * 0.035, h * 0.06, w * 0.93, h * 0.88);
    }
  };
  ctx.fillStyle = ctx.strokeStyle = color;
  for (const blur of [60, 30, 12]) {
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    draw();
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = ctx.strokeStyle = 'rgba(255,250,240,0.85)';
  ctx.globalAlpha = 0.75;
  draw();
  ctx.globalAlpha = 1;
  return clamped(finish(c));
}

// Backlit wall panels: glowing skyline / circuit artwork.
export function glowArtTexture(seed = 1, palette = ['#ff7a1f', '#ffb347', '#ff3d2e']) {
  const W = 512, H = 384;
  const [c, ctx] = canvas(W, H);
  const rand = rng(seed);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#1a0c06');
  g.addColorStop(1, '#070504');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const mode = seed % 3;
  if (mode === 0) {
    // Skyline at dusk.
    ctx.globalCompositeOperation = 'lighter';
    const sun = ctx.createRadialGradient(W * 0.5, H * 0.62, 4, W * 0.5, H * 0.62, H * 0.6);
    sun.addColorStop(0, palette[1]);
    sun.addColorStop(0.25, palette[0]);
    sun.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
    for (let x = 0; x < W;) {
      const bw = 14 + rand() * 40, bh = 60 + rand() * 220;
      ctx.fillStyle = '#080506';
      ctx.fillRect(x, H - bh, bw, bh);
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      for (let k = 0; k < 14; k++) if (rand() > 0.5) ctx.fillRect(x + 3 + rand() * (bw - 6), H - bh + 6 + rand() * (bh - 10), 2, 2);
      x += bw + 1;
    }
  } else {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = palette[Math.floor(rand() * palette.length)];
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 10;
      ctx.globalAlpha = 0.35 + rand() * 0.6;
      ctx.lineWidth = 1 + rand() * 3;
      let x = rand() * W, y = rand() * H;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        if (mode === 1) {
          if (rand() > 0.5) x += (rand() - 0.5) * 220; else y += (rand() - 0.5) * 160;
        } else {
          x += (rand() - 0.5) * 200;
          y += (rand() - 0.5) * 200;
        }
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      if (rand() > 0.6) { ctx.beginPath(); ctx.arc(x, y, 3 + rand() * 6, 0, Math.PI * 2); ctx.stroke(); }
    }
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'source-over';
  return clamped(finish(c));
}

export function terminalTexture(seed = 3, color = '#58f0c8') {
  const W = 512, H = 384;
  const [c, ctx] = canvas(W, H);
  const rand = rng(seed);
  ctx.fillStyle = '#04100f';
  ctx.fillRect(0, 0, W, H);
  ctx.font = '13px Consolas, "Courier New", monospace';
  ctx.shadowColor = color;
  ctx.shadowBlur = 6;
  const words = ['init', 'stud', 'mesh', 'link', '0x3F', 'grid', 'ok', 'sync', 'plate', 'node', '>>', 'load', '32x32', 'snap', 'run', 'pkt'];
  for (let y = 22; y < H - 40; y += 17) {
    let x = 14 + (rand() > 0.7 ? 24 : 0);
    const n = 2 + Math.floor(rand() * 7);
    for (let i = 0; i < n && x < W - 60; i++) {
      const word = words[Math.floor(rand() * words.length)];
      ctx.fillStyle = rand() > 0.85 ? '#ffb347' : color;
      ctx.globalAlpha = 0.55 + rand() * 0.45;
      ctx.fillText(word, x, y);
      x += ctx.measureText(word).width + 10;
    }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = color;
  ctx.fillRect(14, H - 34, 9, 15);
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < H; y += 3) ctx.fillRect(0, y, W, 1);
  return clamped(finish(c));
}

// Rain on glass. 'drops' are beads clinging to the pane, 'runs' are trails
// meant to be scrolled slowly down.
export function rainGlassTexture(kind = 'drops', seed = 2) {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  const rand = rng(seed);
  const bead = (x, y, r) => {
    const g = ctx.createRadialGradient(x - r * 0.2, y + r * 0.35, r * 0.1, x, y, r);
    g.addColorStop(0, 'rgba(235,255,255,0.9)');
    g.addColorStop(0.55, 'rgba(170,225,235,0.3)');
    g.addColorStop(0.9, 'rgba(10,30,40,0.5)');
    g.addColorStop(1, 'rgba(10,30,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  if (kind === 'drops') {
    for (let i = 0; i < 1500; i++) bead(rand() * S, rand() * S, 1 + rand() * rand() * 7);
  } else {
    ctx.lineCap = 'round';
    for (let i = 0; i < 42; i++) {
      let x = rand() * S;
      const y0 = rand() * S, len = 120 + rand() * 520;
      for (let y = y0; y < y0 + len; y += 6) {
        x += (rand() - 0.5) * 2.4;
        const t = (y - y0) / len;
        ctx.strokeStyle = `rgba(200,240,248,${0.05 + t * 0.2})`;
        ctx.lineWidth = 1.2 + t * 2.4;
        for (const oy of [0, -S]) {
          ctx.beginPath();
          ctx.moveTo(x, y + oy);
          ctx.lineTo(x, y + 7 + oy);
          ctx.stroke();
        }
      }
      bead(x, (y0 + len) % S, 4 + rand() * 4);
    }
  }
  return finish(c);
}

// ------------------------------------------------------------------- forest

export function barkTexture({ seed = 4, base = '#4a3c30', dark = '18,13,10', light = '150,132,110' } = {}) {
  const W = 512, H = 1024;
  const [c, ctx] = canvas(W, H);
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  clouds(ctx, W, H, rand, { alpha: 0.5 });
  ctx.lineCap = 'round';
  for (let i = 0; i < 300; i++) {
    let x = rand() * W;
    const y0 = rand() * H - 100, len = 80 + rand() * 420;
    const isDark = rand() > 0.38;
    ctx.strokeStyle = `rgba(${isDark ? dark : light},${isDark ? 0.25 + rand() * 0.45 : 0.08 + rand() * 0.16})`;
    ctx.lineWidth = isDark ? 2 + rand() * 7 : 1 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    for (let y = y0; y < y0 + len; y += 22) {
      x += (rand() - 0.5) * 9;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Lichen flecks.
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? '150,165,120' : '190,190,170'},${0.08 + rand() * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(rand() * W, rand() * H, 3 + rand() * 14, 3 + rand() * 10, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  grainNoise(ctx, W, H, 18, rand);
  return mirrored(finish(c));
}

export function forestFloorTexture(seed = 12) {
  const S = 2048;
  const [c, ctx] = canvas(S, S);
  const rand = rng(seed);
  ctx.fillStyle = '#3a2f22';
  ctx.fillRect(0, 0, S, S);
  clouds(ctx, S, S, rand, { alpha: 0.55 });
  // Moss.
  for (let i = 0; i < 90; i++) {
    const x = rand() * S, y = rand() * S, r = 50 + rand() * 260;
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    const col = rand() > 0.5 ? '78,110,38' : '58,92,34';
    g.addColorStop(0, `rgba(${col},${0.35 + rand() * 0.35})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Needle litter.
  const needles = ['150,112,62', '112,82,46', '170,134,78', '84,62,38', '120,96,50'];
  ctx.lineCap = 'round';
  for (let i = 0; i < 16000; i++) {
    const x = rand() * S, y = rand() * S, a = rand() * Math.PI, l = 7 + rand() * 16;
    ctx.strokeStyle = `rgba(${needles[Math.floor(rand() * needles.length)]},${0.25 + rand() * 0.5})`;
    ctx.lineWidth = 0.8 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // Fallen leaves, twigs, pebbles.
  const leaves = ['168,120,40', '120,78,34', '190,150,60', '96,70,40', '140,96,44'];
  for (let i = 0; i < 520; i++) {
    ctx.fillStyle = `rgba(${leaves[Math.floor(rand() * leaves.length)]},${0.5 + rand() * 0.4})`;
    ctx.beginPath();
    ctx.ellipse(rand() * S, rand() * S, 6 + rand() * 12, 3 + rand() * 6, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 110; i++) {
    const x = rand() * S, y = rand() * S, a = rand() * Math.PI, l = 30 + rand() * 120;
    ctx.strokeStyle = `rgba(48,34,22,${0.5 + rand() * 0.4})`;
    ctx.lineWidth = 1.5 + rand() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (rand() - 0.5) * 20, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  for (let i = 0; i < 160; i++) {
    const x = rand() * S, y = rand() * S, r = 2 + rand() * 7;
    ctx.fillStyle = `rgba(${120 + rand() * 50},${118 + rand() * 46},${108 + rand() * 40},0.7)`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.75, rand() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  grainNoise(ctx, S, S, 16, rand);
  return mirrored(finish(c));
}

// Alpha-cut foliage cards.
export function foliageTexture(kind, seed = 1) {
  const S = 512;
  const [c, ctx] = canvas(S, S);
  const rand = rng(seed);
  ctx.lineCap = 'round';
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const line = (x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };

  if (kind === 'spruce') {
    // A flat spray seen from above: stem runs left to right along the middle.
    const greens = ['#12281a', '#1a3a22', '#23502a', '#2f6634', '#3f7d3c', '#172f1d'];
    const twig = (x, y, ang, len, nl) => {
      ctx.strokeStyle = '#33261a';
      ctx.lineWidth = 2.2;
      line(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      for (let s = 0; s < len; s += 2) {
        const px = x + Math.cos(ang) * s, py = y + Math.sin(ang) * s;
        for (const side of [-1, 1]) {
          const a = ang + side * (0.75 + rand() * 0.5), l = nl * (0.7 + rand() * 0.6);
          ctx.strokeStyle = s > len * 0.8 ? '#4f9146' : pick(greens);
          ctx.lineWidth = 1.7;
          line(px, py, px + Math.cos(a) * l, py + Math.sin(a) * l);
        }
      }
    };
    for (let x = 14; x < 480; x += 17 + rand() * 9) {
      const len = (1 - x / 520) * 205 + 16;
      for (const side of [-1, 1]) {
        const ang = side * (1.02 + rand() * 0.22);
        twig(x, 256, ang, len * (0.8 + rand() * 0.25), 11);
        if (len > 90) {
          const mx = x + Math.cos(ang) * len * 0.5, my = 256 + Math.sin(ang) * len * 0.5;
          twig(mx, my, ang - side * 0.75, len * 0.38, 9);
        }
      }
    }
    twig(4, 256, 0, 496, 13);
  } else if (kind === 'leaves') {
    const greens = ['#2f6a23', '#3f7d2c', '#4d9131', '#61a53a', '#7dbb45', '#94cc55', '#a9d968'];
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2;
      ctx.strokeStyle = '#3b2c1c';
      ctx.lineWidth = 3;
      line(256, 256, 256 + Math.cos(a) * 200, 256 + Math.sin(a) * 200);
    }
    const N = 110;
    for (let i = 0; i < N; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 205;
      const x = 256 + Math.cos(a) * r, y = 256 + Math.sin(a) * r;
      const len = 34 + rand() * 34, wd = len * (0.36 + rand() * 0.14), rot = a + (rand() - 0.5) * 1.6;
      const tone = Math.min(greens.length - 1, Math.floor((i / N) * greens.length + rand() * 1.5));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = greens[tone];
      ctx.beginPath();
      ctx.moveTo(-len / 2, 0);
      ctx.bezierCurveTo(-len / 4, -wd, len / 4, -wd * 0.8, len / 2, 0);
      ctx.bezierCurveTo(len / 4, wd * 0.8, -len / 4, wd, -len / 2, 0);
      ctx.fill();
      ctx.strokeStyle = 'rgba(220,240,170,0.35)';
      ctx.lineWidth = 1;
      line(-len / 2, 0, len / 2, 0);
      ctx.restore();
    }
  } else if (kind === 'grass') {
    const greens = ['#3d6b25', '#4f8230', '#66993a', '#84ad48', '#a3b858', '#2f5620'];
    for (let i = 0; i < 70; i++) {
      const x0 = 256 + (rand() - 0.5) * 150, tipX = x0 + (rand() - 0.5) * 380, tipY = 20 + rand() * 330;
      const cx = x0 + (tipX - x0) * 0.25 + (rand() - 0.5) * 30, cy = 512 - (512 - tipY) * 0.75;
      const wd = 4 + rand() * 6;
      ctx.fillStyle = pick(greens);
      ctx.beginPath();
      ctx.moveTo(x0 - wd, 512);
      ctx.quadraticCurveTo(cx - wd * 0.5, cy, tipX, tipY);
      ctx.quadraticCurveTo(cx + wd * 0.5, cy, x0 + wd, 512);
      ctx.fill();
    }
  } else if (kind === 'fern') {
    const greens = ['#2f6426', '#3c7a2e', '#4d9136', '#63a640'];
    ctx.strokeStyle = '#3a4a22';
    ctx.lineWidth = 4;
    line(256, 508, 256, 14);
    for (let y = 490; y > 20; y -= 15) {
      const t = (490 - y) / 470;
      const len = Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) * 190 + 8;
      for (const side of [-1, 1]) {
        const ang = -Math.PI / 2 + side * (1.15 - t * 0.25);
        const ex = 256 + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
        ctx.strokeStyle = '#33521f';
        ctx.lineWidth = 1.6;
        line(256, y, ex, ey);
        for (let s = 0.08; s < 1; s += 0.085) {
          const px = 256 + (ex - 256) * s, py = y + (ey - y) * s, pl = (1 - s) * 15 + 3;
          ctx.fillStyle = pick(greens);
          for (const ps of [-1, 1]) {
            ctx.beginPath();
            ctx.ellipse(px + Math.cos(ang + ps * 1.35) * pl * 0.5, py + Math.sin(ang + ps * 1.35) * pl * 0.5, pl * 0.55, 2.6, ang + ps * 1.35, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }
  return clamped(finish(c));
}

// Sky dome: latitude gradient with a soft glow around the sun.
export function skyDomeTexture({
  zenith = '#6fa6dc', mid = '#b9d6ee', horizon = '#f1f3e2', sunU = 0.5, sunV = 0.3,
} = {}) {
  const W = 1024, H = 512;
  const [c, ctx] = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, zenith);
  g.addColorStop(0.32, mid);
  g.addColorStop(0.5, horizon);
  g.addColorStop(1, horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  clouds(ctx, W, H, rng(8), { alpha: 0.16, mode: 'screen', start: 6, octaves: 5 });
  for (const off of [-W, 0, W]) {
    const x = sunU * W + off, y = sunV * H;
    const s = ctx.createRadialGradient(x, y, 2, x, y, 300);
    s.addColorStop(0, 'rgba(255,252,235,1)');
    s.addColorStop(0.08, 'rgba(255,248,220,0.75)');
    s.addColorStop(0.4, 'rgba(255,244,214,0.22)');
    s.addColorStop(1, 'rgba(255,244,214,0)');
    ctx.fillStyle = s;
    ctx.fillRect(x - 300, y - 300, 600, 600);
  }
  const t = finish(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Tileable ripple normal map for the lake.
export function waterNormalsTexture(S = 256, seed = 9) {
  const rand = rng(seed);
  const waves = [];
  for (let i = 0; i < 22; i++) {
    let kx = 0, ky = 0;
    while (kx === 0 && ky === 0) {
      kx = Math.round((rand() - 0.5) * 22);
      ky = Math.round((rand() - 0.5) * 22);
    }
    const k = Math.hypot(kx, ky);
    waves.push({ kx, ky, a: (0.6 + rand() * 0.8) / k ** 1.15, ph: rand() * Math.PI * 2 });
  }
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S);
  const tau = Math.PI * 2;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let dx = 0, dy = 0;
      for (const wv of waves) {
        const co = Math.cos((tau * (wv.kx * x + wv.ky * y)) / S + wv.ph) * wv.a;
        dx += co * wv.kx;
        dy += co * wv.ky;
      }
      const nx = -dx * 0.5, ny = -dy * 0.5;
      const inv = 1 / Math.hypot(nx, ny, 1);
      const i = (y * S + x) * 4;
      img.data[i] = (nx * inv * 0.5 + 0.5) * 255;
      img.data[i + 1] = (ny * inv * 0.5 + 0.5) * 255;
      img.data[i + 2] = (inv * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finish(c, { srgb: false });
}

// Soft shaft of light: streaky core fading to the edges and towards the ground.
export function lightShaftTexture(seed = 6) {
  const W = 128, H = 512;
  const [c, ctx] = canvas(W, H);
  const rand = rng(seed);
  for (let i = 0; i < 26; i++) {
    const x = rand() * W, sw = 6 + rand() * 40;
    const g = ctx.createLinearGradient(x - sw, 0, x + sw, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.5, `rgba(255,255,255,${0.05 + rand() * 0.12})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - sw, 0, sw * 2, H);
  }
  ctx.globalCompositeOperation = 'destination-in';
  const side = ctx.createLinearGradient(0, 0, W, 0);
  side.addColorStop(0, 'rgba(0,0,0,0)');
  side.addColorStop(0.3, 'rgba(0,0,0,1)');
  side.addColorStop(0.7, 'rgba(0,0,0,1)');
  side.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, W, H);
  const v = ctx.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(0.12, 'rgba(0,0,0,1)');
  v.addColorStop(0.6, 'rgba(0,0,0,0.6)');
  v.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
  return clamped(finish(c));
}

export function softDotTexture() {
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return clamped(finish(c));
}

// ---------------------------------------------------------------- apartment

// Facade of a neighbouring housing block: bands of wide windows, a few lit.
export function blockWindowsTexture(seed = 1) {
  const W = 256, H = 512;
  const [c, ctx] = canvas(W, H);
  const rand = rng(seed);
  ctx.fillStyle = '#10151b';
  ctx.fillRect(0, 0, W, H);
  clouds(ctx, W, H, rand, { alpha: 0.35, start: 6, octaves: 4 });
  const lit = ['205,235,215', '170,225,215', '240,224,150', '150,200,235', '225,240,230'];
  for (let y = 10; y < H - 12; y += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y + 22, W, 3);
    for (let x = 8; x < W - 20; x += 32) {
      ctx.fillStyle = '#070a0e';
      ctx.fillRect(x, y, 22, 17);
      const r = rand();
      if (r > 0.74) {
        ctx.fillStyle = `rgba(${lit[Math.floor(rand() * lit.length)]},${0.35 + rand() * 0.65})`;
        ctx.fillRect(x + 1, y + 1, r > 0.9 ? 20 : 9 + Math.floor(rand() * 2) * 11, 15);
        // Blind slats or a mullion.
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(x + 10, y, 2, 17);
      }
    }
  }
  return finish(c);
}

// Dark slate floor tiles with tone variation and tight grout lines.
export function slateTilesTexture(seed = 3) {
  const S = 1024, n = 4, ts = S / n;
  const [c, ctx] = canvas(S, S);
  const rand = rng(seed);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 34 + rand() * 30;
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 3})`;
      ctx.fillRect(i * ts, j * ts, ts, ts);
    }
  }
  clouds(ctx, S, S, rand, { alpha: 0.45 });
  clouds(ctx, S, S, rand, { alpha: 0.3, mode: 'soft-light', start: 32, octaves: 4 });
  // Cleft marks.
  for (let i = 0; i < 260; i++) {
    ctx.strokeStyle = `rgba(${rand() > 0.5 ? '190,200,196' : '0,0,0'},${0.03 + rand() * 0.07})`;
    ctx.lineWidth = 0.6 + rand() * 2;
    const x = rand() * S, y = rand() * S, a = rand() * Math.PI, l = 20 + rand() * 120;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  for (let i = 0; i <= n; i++) {
    ctx.fillStyle = 'rgba(8,10,10,0.9)';
    ctx.fillRect(i * ts - 2, 0, 4, S);
    ctx.fillRect(0, i * ts - 2, S, 4);
  }
  grainNoise(ctx, S, S, 10, rand);
  const t = finish(c);
  return t;
}

// Glazed square wall tiles with grout, for the apartment's kitchen.
export function glazedTileTexture(seed = 6) {
  const S = 512, n = 4, ts = S / n;
  const [c, ctx] = canvas(S, S);
  const rand = rng(seed);
  ctx.fillStyle = '#8f8873';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const v = 226 + rand() * 24;
      const g = ctx.createLinearGradient(i * ts, j * ts, i * ts + ts, j * ts + ts);
      g.addColorStop(0, `rgb(${v},${v - 8},${v - 34})`);
      g.addColorStop(1, `rgb(${v - 22},${v - 32},${v - 62})`);
      ctx.fillStyle = g;
      ctx.fillRect(i * ts + 4, j * ts + 4, ts - 8, ts - 8);
    }
  }
  grainNoise(ctx, S, S, 8, rand);
  return finish(c);
}
