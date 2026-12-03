import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

export function grainNoise(ctx, w, h, amount, rand) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

export function finish(c, { repeat = [1, 1], srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Grain runs along the texture's U axis.
export function woodTexture({
  w = 2048, h = 1024, base = '#b58a5c', dark = '70,42,20', light = '236,205,160',
  planks = 0, seed = 7, repeat = [1, 1], contrast = 1,
} = {}) {
  const [c, ctx] = canvas(w, h);
  const rand = rng(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Broad tonal drift between growth bands.
  for (let i = 0; i < 46; i++) {
    const y = rand() * h, bh = 20 + rand() * 130;
    ctx.fillStyle = `rgba(${rand() > 0.5 ? dark : light},${(0.03 + rand() * 0.06) * contrast})`;
    ctx.fillRect(0, y, w, bh);
  }

  // Fine grain lines that wander slightly.
  for (let i = 0; i < 1500; i++) {
    let y = rand() * h;
    ctx.strokeStyle = `rgba(${rand() > 0.35 ? dark : light},${(0.03 + rand() * 0.1) * contrast})`;
    ctx.lineWidth = 0.4 + rand() * 1.8;
    ctx.beginPath();
    ctx.moveTo(-8, y);
    const drift = (rand() - 0.5) * 2.2;
    for (let x = 0; x <= w + 64; x += 64) {
      y += drift + (rand() - 0.5) * 2.6;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // A few cathedral arches.
  for (let i = 0; i < 9; i++) {
    const cx = rand() * w, cy = rand() * h;
    const rings = 5 + Math.floor(rand() * 6);
    for (let r = 0; r < rings; r++) {
      ctx.strokeStyle = `rgba(${dark},${(0.035 + rand() * 0.05) * contrast})`;
      ctx.lineWidth = 1 + rand() * 2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 160 + r * 70 + rand() * 20, 6 + r * 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (planks > 0) {
    const ph = h / planks;
    for (let i = 0; i < planks; i++) {
      ctx.fillStyle = `rgba(${rand() > 0.5 ? dark : light},${0.04 + rand() * 0.1})`;
      ctx.fillRect(0, i * ph, w, ph);
      ctx.fillStyle = 'rgba(20,10,4,0.75)';
      ctx.fillRect(0, i * ph - 1.5, w, 3);
      const joint = rand() * w;
      ctx.fillRect(joint, i * ph, 3, ph);
    }
  }

  grainNoise(ctx, w, h, 14, rand);
  return finish(c, { repeat });
}

export function plasterTexture({ color = '#cfc6b6', seed = 3, repeat = [3, 2] } = {}) {
  const [c, ctx] = canvas(512, 512);
  const rand = rng(seed);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '0,0,0'},${rand() * 0.025})`;
    const s = 6 + rand() * 40;
    ctx.fillRect(rand() * 512, rand() * 512, s, s * (0.4 + rand()));
  }
  grainNoise(ctx, 512, 512, 9, rand);
  return finish(c, { repeat });
}

// Self-healing cutting mat with a centimetre grid.
// A cutting mat in any colour: the print is a lighter tint of the mat on dark
// colours and a darker one on pale colours.
// The printed grid is the build grid: one square per stud, a heavier line every
// four studs. `grid` is { x, z, nx, nz, pitch }: where the grid starts, in cm
// from the mat's back-left corner, how many studs it spans and the stud pitch.
export function matTexture(wCm, dCm, color = '#1f5a47', grid = { x: 1, z: 1, nx: wCm - 2, nz: dCm - 2, pitch: 1 }) {
  const s = 44; // px per cm
  const [c, ctx] = canvas(wCm * s, dCm * s);
  const rand = rng(11);
  const base = new THREE.Color(color);
  const hsl = base.getHSL({});
  const pale = hsl.l > 0.55;
  const k = new THREE.Color().setHSL(hsl.h, hsl.s * 0.45, pale ? Math.max(0, hsl.l - 0.42) : Math.min(1, hsl.l + 0.6));
  const ink = (a) => 'rgba(' + [k.r, k.g, k.b].map((v) => Math.round(v * 255)).join(',') + ',' + a + ')';
  ctx.fillStyle = '#' + base.getHexString();
  ctx.fillRect(0, 0, c.width, c.height);
  grainNoise(ctx, c.width, c.height, 10, rand);
  const x0 = grid.x * s, z0 = grid.z * s, step = grid.pitch * s;
  const x1 = x0 + grid.nx * step, z1 = z0 + grid.nz * step;
  const heavy = (i, n) => i % 4 === 0 || i === n;
  ctx.strokeStyle = ink(0.34);
  for (let i = 0; i <= grid.nx; i++) {
    ctx.lineWidth = heavy(i, grid.nx) ? 2.2 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x0 + i * step, z0);
    ctx.lineTo(x0 + i * step, z1);
    ctx.stroke();
  }
  for (let j = 0; j <= grid.nz; j++) {
    ctx.lineWidth = heavy(j, grid.nz) ? 2.2 : 0.8;
    ctx.beginPath();
    ctx.moveTo(x0, z0 + j * step);
    ctx.lineTo(x1, z0 + j * step);
    ctx.stroke();
  }
  // Stud counts along the front edge.
  ctx.fillStyle = ink(0.55);
  ctx.font = `${s * 0.36}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let i = 0; i <= grid.nx; i += 4) ctx.fillText(String(i), x0 + i * step, z1 + s * 0.55);
  // Old knife scores.
  for (let i = 0; i < 40; i++) {
    ctx.strokeStyle = `rgba(0,0,0,${0.08 + rand() * 0.16})`;
    ctx.lineWidth = 0.8 + rand();
    const x = rand() * c.width, y = rand() * c.height, a = rand() * Math.PI, l = 40 + rand() * 300;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  return finish(c);
}

export function skyTexture() {
  const [c, ctx] = canvas(256, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#bcd9f6');
  g.addColorStop(0.55, '#eaf2fa');
  g.addColorStop(0.72, '#f6efe0');
  g.addColorStop(0.73, '#9fb39a');
  g.addColorStop(1, '#6f8a6c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 512);
  const rand = rng(5);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(70,105,75,${0.25 + rand() * 0.3})`;
    ctx.beginPath();
    ctx.arc(rand() * 256, 372 + rand() * 20, 14 + rand() * 26, 0, Math.PI * 2);
    ctx.fill();
  }
  return finish(c);
}

// A page of graph paper with a rough build sketch.
export function sketchTexture() {
  const [c, ctx] = canvas(600, 800);
  const rand = rng(21);
  ctx.fillStyle = '#f3efe4';
  ctx.fillRect(0, 0, 600, 800);
  ctx.strokeStyle = 'rgba(90,140,190,0.3)';
  ctx.lineWidth = 1;
  for (let x = 20; x < 600; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 800); ctx.stroke(); }
  for (let y = 20; y < 800; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(600, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(40,44,60,0.8)';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  const wob = () => (rand() - 0.5) * 3;
  const box = (x, y, w, h) => {
    ctx.beginPath();
    ctx.moveTo(x + wob(), y + wob());
    ctx.lineTo(x + w + wob(), y + wob());
    ctx.lineTo(x + w + wob(), y + h + wob());
    ctx.lineTo(x + wob(), y + h + wob());
    ctx.closePath();
    ctx.stroke();
  };
  // A little house elevation in brick courses.
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      if (row < 2 && col === 2) continue;
      box(120 + col * 72 + (row % 2) * 36 - 18, 470 - row * 40, 72, 40);
    }
  }
  ctx.beginPath();
  ctx.moveTo(80, 270); ctx.lineTo(300, 150); ctx.lineTo(530, 270); ctx.closePath();
  ctx.stroke();
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(100, 560); ctx.lineTo(500, 560); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(100, 552); ctx.lineTo(100, 568); ctx.moveTo(500, 552); ctx.lineTo(500, 568); ctx.stroke();
  ctx.fillStyle = 'rgba(40,44,60,0.8)';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('32 studs', 256, 590);
  ctx.fillText('roof: plates, 2 colours?', 120, 680);
  return finish(c);
}

export function artTexture() {
  const [c, ctx] = canvas(400, 520);
  const rand = rng(42);
  ctx.fillStyle = '#ece4d2';
  ctx.fillRect(0, 0, 400, 520);
  const cols = ['#c8553d', '#28536b', '#f2b134', '#7ea172', '#2b2d42'];
  for (let i = 0; i < 9; i++) {
    ctx.fillStyle = cols[i % cols.length];
    ctx.globalAlpha = 0.9;
    const w = 50 + rand() * 130, h = 40 + rand() * 150;
    ctx.fillRect(30 + rand() * (340 - w), 30 + rand() * (460 - h), w, h);
  }
  ctx.globalAlpha = 1;
  grainNoise(ctx, 400, 520, 16, rand);
  return finish(c);
}
