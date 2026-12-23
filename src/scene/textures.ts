import * as THREE from 'three';

function makeCanvas(width: number, height = width): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function drawScalesOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cols: number,
  rows: number,
  strokeStyle: string,
  highlightStyle: string,
  startU = 0.22
) {
  const cw = w / cols;
  const ch = h / rows;
  ctx.lineWidth = Math.max(1, ch * 0.11);
  for (let r = 0; r <= rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const cx = c * cw + offset;
      if (cx < w * startU) continue;
      const cy = r * ch;
      ctx.strokeStyle = strokeStyle;
      ctx.beginPath();
      ctx.arc(cx, cy, cw * 0.56, -Math.PI * 0.48, Math.PI * 0.48);
      ctx.stroke();

      ctx.strokeStyle = highlightStyle;
      ctx.beginPath();
      ctx.arc(cx - cw * 0.12, cy, cw * 0.46, -Math.PI * 0.34, Math.PI * 0.34);
      ctx.stroke();
    }
  }
}

function drawFishEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  irisOuter: string,
  irisInner: string
) {
  // Subtle recessed dark socket shadow
  const sock = ctx.createRadialGradient(x, y, r * 0.65, x, y, r * 1.45);
  sock.addColorStop(0, 'rgba(6, 16, 26, 0.55)');
  sock.addColorStop(1, 'rgba(6, 16, 26, 0)');
  ctx.fillStyle = sock;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
  ctx.fill();

  // Metallic iris ring
  const iris = ctx.createRadialGradient(x, y, r * 0.35, x, y, r);
  iris.addColorStop(0, irisInner);
  iris.addColorStop(0.75, irisOuter);
  iris.addColorStop(1, '#101820');
  ctx.fillStyle = iris;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  // Glossy deep pupil
  ctx.fillStyle = '#05080d';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.56, 0, Math.PI * 2);
  ctx.fill();

  // Twin wet catchlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.arc(x - r * 0.24, y - r * 0.28, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(210, 245, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(x + r * 0.26, y + r * 0.24, r * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

function drawGillAndMouth(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  darkColor: string,
  sheenColor: string
) {
  // Curved gill operculum seam
  ctx.strokeStyle = darkColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(w * 0.21, h * 0.16);
  ctx.bezierCurveTo(w * 0.30, h * 0.36, w * 0.30, h * 0.68, w * 0.19, h * 0.85);
  ctx.stroke();

  ctx.strokeStyle = sheenColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w * 0.20, h * 0.18);
  ctx.bezierCurveTo(w * 0.285, h * 0.36, w * 0.285, h * 0.68, w * 0.18, h * 0.83);
  ctx.stroke();

  // Subtle mouth line
  ctx.strokeStyle = darkColor;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.56);
  ctx.quadraticCurveTo(w * 0.055, h * 0.54, w * 0.09, h * 0.6);
  ctx.stroke();
}

function makeFishTexture(
  w: number,
  h: number,
  maxAnisotropy: number,
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(w, h);
  paint(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTextures {
  softParticle: THREE.CanvasTexture;
  rockBump: THREE.CanvasTexture;
  rockColor: THREE.CanvasTexture;
  sandBump: THREE.CanvasTexture;
  organicBump: THREE.CanvasTexture;
  wreckColor: THREE.CanvasTexture;
  lensDirt: THREE.CanvasTexture;
  fishScaleBump: THREE.CanvasTexture;
  fishMackerelColor: THREE.CanvasTexture;
  fishReefColor: THREE.CanvasTexture;
  fishTunaColor: THREE.CanvasTexture;
  fishFinAlpha: THREE.CanvasTexture;
  lanternfishColor: THREE.CanvasTexture;
  anglerfishColor: THREE.CanvasTexture;
  snailfishColor: THREE.CanvasTexture;
  whaleSkinColor: THREE.CanvasTexture;
  turtleShellColor: THREE.CanvasTexture;
  mantaColor: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Soft radial sprite for marine snow, bubbles, bioluminescence
  const [pCanvas, pCtx] = makeCanvas(64);
  const pGrad = pCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  pGrad.addColorStop(0, 'rgba(255,255,255,1)');
  pGrad.addColorStop(0.28, 'rgba(230,248,255,0.75)');
  pGrad.addColorStop(0.65, 'rgba(180,225,255,0.18)');
  pGrad.addColorStop(1, 'rgba(0,0,0,0)');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 64, 64);
  const softParticle = new THREE.CanvasTexture(pCanvas);
  softParticle.colorSpace = THREE.SRGBColorSpace;

  // 2. Rock & Reef bump + color
  const [rbCanvas, rbCtx] = makeCanvas(256);
  rbCtx.fillStyle = '#808080';
  rbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 2 + Math.random() * 14;
    const v = Math.floor(70 + Math.random() * 125);
    rbCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    rbCtx.beginPath();
    rbCtx.arc(x, y, r, 0, Math.PI * 2);
    rbCtx.fill();
  }
  const rockBump = new THREE.CanvasTexture(rbCanvas);
  rockBump.wrapS = rockBump.wrapT = THREE.RepeatWrapping;
  rockBump.anisotropy = maxAnisotropy;

  const [rcCanvas, rcCtx] = makeCanvas(256);
  rcCtx.fillStyle = '#4e5d66';
  rcCtx.fillRect(0, 0, 256, 256);
  const coralPalette = ['#5e6970', '#3f515c', '#74635c', '#4a5a4e', '#6d777d'];
  for (let i = 0; i < 900; i++) {
    rcCtx.fillStyle = coralPalette[i % coralPalette.length];
    rcCtx.globalAlpha = 0.28;
    rcCtx.beginPath();
    rcCtx.arc(Math.random() * 256, Math.random() * 256, 3 + Math.random() * 18, 0, Math.PI * 2);
    rcCtx.fill();
  }
  rcCtx.globalAlpha = 1;
  const rockColor = new THREE.CanvasTexture(rcCanvas);
  rockColor.colorSpace = THREE.SRGBColorSpace;
  rockColor.wrapS = rockColor.wrapT = THREE.RepeatWrapping;
  rockColor.anisotropy = maxAnisotropy;

  // 3. Abyssal sand ripples bump
  const [sbCanvas, sbCtx] = makeCanvas(256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x += 2) {
      const ripple = Math.sin(y * 0.22 + Math.sin(x * 0.08) * 1.6) * 0.5 + 0.5;
      const grain = (Math.random() - 0.5) * 28;
      const val = Math.max(0, Math.min(255, Math.floor(ripple * 180 + 40 + grain)));
      sbCtx.fillStyle = `rgb(${val},${val},${val})`;
      sbCtx.fillRect(x, y, 2, 1);
    }
  }
  const sandBump = new THREE.CanvasTexture(sbCanvas);
  sandBump.wrapS = sandBump.wrapT = THREE.RepeatWrapping;
  sandBump.repeat.set(10, 10);
  sandBump.anisotropy = maxAnisotropy;

  // 4. Organic skin & barnacle bump
  const [obCanvas, obCtx] = makeCanvas(256);
  obCtx.fillStyle = '#7c7c7c';
  obCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const shade = Math.floor(95 + Math.random() * 75);
    obCtx.fillStyle = `rgba(${shade},${shade},${shade},0.28)`;
    obCtx.beginPath();
    obCtx.ellipse(
      Math.random() * 256,
      Math.random() * 256,
      2 + Math.random() * 10,
      1 + Math.random() * 4,
      Math.random() * 0.3,
      0,
      Math.PI * 2
    );
    obCtx.fill();
  }
  const organicBump = new THREE.CanvasTexture(obCanvas);
  organicBump.wrapS = organicBump.wrapT = THREE.RepeatWrapping;
  organicBump.anisotropy = maxAnisotropy;

  // 5. Shipwreck rusted steel & waterlogged timber
  const [wkCanvas, wkCtx] = makeCanvas(256);
  wkCtx.fillStyle = '#3c342e';
  wkCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    wkCtx.fillStyle = y % 24 === 0 ? 'rgba(85,48,32,0.45)' : 'rgba(32,36,40,0.45)';
    wkCtx.fillRect(0, y, 256, 10);
  }
  for (let i = 0; i < 450; i++) {
    wkCtx.fillStyle = i % 3 === 0 ? 'rgba(130,66,38,0.35)' : 'rgba(62,76,72,0.3)';
    wkCtx.fillRect(Math.random() * 256, Math.random() * 256, 4 + Math.random() * 16, 2 + Math.random() * 6);
  }
  const wreckColor = new THREE.CanvasTexture(wkCanvas);
  wreckColor.colorSpace = THREE.SRGBColorSpace;
  wreckColor.wrapS = wreckColor.wrapT = THREE.RepeatWrapping;
  wreckColor.anisotropy = maxAnisotropy;

  // 6. Subtle optical lens dirt / micro-droplet texture
  const [ldCanvas, ldCtx] = makeCanvas(256);
  ldCtx.fillStyle = '#000000';
  ldCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 85; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 4 + Math.random() * 22;
    const g = ldCtx.createRadialGradient(x, y, 0, x, y, r);
    const alpha = 0.04 + Math.random() * 0.09;
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ldCtx.fillStyle = g;
    ldCtx.beginPath();
    ldCtx.arc(x, y, r, 0, Math.PI * 2);
    ldCtx.fill();
  }
  const lensDirt = new THREE.CanvasTexture(ldCanvas);

  // 7. Crisp overlapping fish scale bump map (512×256)
  const [fsCanvas, fsCtx] = makeCanvas(512, 256);
  fsCtx.fillStyle = '#808080';
  fsCtx.fillRect(0, 0, 512, 256);
  const sCols = 34;
  const sRows = 16;
  const scW = 512 / sCols;
  const scH = 256 / sRows;
  for (let r = 0; r <= sRows; r++) {
    const offset = r % 2 === 0 ? 0 : scW * 0.5;
    for (let c = -1; c <= sCols; c++) {
      const cx = c * scW + offset;
      if (cx < 98) continue; // smoother head / operculum plate
      const cy = r * scH;
      const g = fsCtx.createRadialGradient(cx - scW * 0.25, cy, 1, cx, cy, scW * 0.72);
      g.addColorStop(0, '#dadada');
      g.addColorStop(0.75, '#767676');
      g.addColorStop(1, '#303030');
      fsCtx.fillStyle = g;
      fsCtx.beginPath();
      fsCtx.arc(cx, cy, scW * 0.62, -Math.PI * 0.55, Math.PI * 0.55);
      fsCtx.fill();
    }
  }
  // Subtle lateral line ridge
  fsCtx.strokeStyle = '#c8c8c8';
  fsCtx.lineWidth = 2.5;
  fsCtx.beginPath();
  fsCtx.moveTo(130, 118);
  fsCtx.quadraticCurveTo(280, 92, 508, 128);
  fsCtx.stroke();
  const fishScaleBump = new THREE.CanvasTexture(fsCanvas);
  fishScaleBump.anisotropy = maxAnisotropy;

  // 8. Painted Pacific Mackerel / Sardine texture (512×256)
  // Note: u = 0 is snout, u = 1 is tail base; v = 0 is dorsal back, v = 1 is belly (Canvas Y down).
  const fishMackerelColor = makeFishTexture(512, 256, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#0f3654');
    grad.addColorStop(0.24, '#1b6d8c');
    grad.addColorStop(0.42, '#4ea9bd');
    grad.addColorStop(0.56, '#c8e4ec');
    grad.addColorStop(0.78, '#edf5f8');
    grad.addColorStop(1.0, '#d5e4ea');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Classic wavy dark mackerel tiger bars across dorsal back
    ctx.strokeStyle = 'rgba(7, 30, 48, 0.65)';
    ctx.lineWidth = 6;
    for (let x = 135; x < 485; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x - 10, 38, x + 12, 68, x - 4, 108);
      ctx.stroke();
    }

    // Iridescent turquoise-gold lateral stripe
    const stripe = ctx.createLinearGradient(0, 104, 0, 138);
    stripe.addColorStop(0, 'rgba(60, 232, 224, 0)');
    stripe.addColorStop(0.5, 'rgba(130, 248, 255, 0.52)');
    stripe.addColorStop(1, 'rgba(255, 222, 135, 0)');
    ctx.fillStyle = stripe;
    ctx.fillRect(105, 102, 407, 40);

    drawScalesOverlay(ctx, w, h, 34, 16, 'rgba(18, 50, 72, 0.24)', 'rgba(255, 255, 255, 0.30)');
    drawGillAndMouth(ctx, w, h, 'rgba(10, 28, 42, 0.72)', 'rgba(220, 248, 255, 0.55)');
    drawFishEye(ctx, w * 0.125, h * 0.42, 18, '#b8dce8', '#f2fbff');
  });

  // 9b. Pelagic Yellowfin Tuna / Trevally Predator texture (512×256)
  // Deep midnight navy dorsal, shimmering platinum-silver flank, brilliant yellow finlets
  const fishTunaColor = makeFishTexture(512, 256, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#0a1d30');
    grad.addColorStop(0.24, '#0e3352');
    grad.addColorStop(0.48, '#4f8ba6');
    grad.addColorStop(0.72, '#cce3ed');
    grad.addColorStop(1.0, '#f2fafe');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Brilliant golden finlets along caudal peduncle
    ctx.fillStyle = '#ffcc1a';
    for (let i = 0; i < 7; i++) {
      const fx = w * 0.58 + i * 22;
      ctx.beginPath();
      ctx.moveTo(fx, h * 0.16);
      ctx.lineTo(fx + 9, h * 0.04);
      ctx.lineTo(fx + 16, h * 0.16);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(fx, h * 0.84);
      ctx.lineTo(fx + 9, h * 0.96);
      ctx.lineTo(fx + 16, h * 0.84);
      ctx.closePath();
      ctx.fill();
    }

    // Iridescent lateral line
    ctx.strokeStyle = 'rgba(78, 204, 238, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h * 0.44);
    ctx.quadraticCurveTo(w * 0.45, h * 0.48, w * 0.96, h * 0.5);
    ctx.stroke();

    drawScalesOverlay(ctx, w, h, 34, 16, 'rgba(8, 28, 44, 0.28)', 'rgba(215, 245, 255, 0.5)');
    drawGillAndMouth(ctx, w, h, 'rgba(10, 24, 38, 0.85)', 'rgba(220, 242, 252, 0.7)');
    drawFishEye(ctx, w * 0.12, h * 0.41, 23, '#071521', '#99d4ee');
  });

  // 9. Painted Coral Reef Snapper / Anthias texture (512×256)
  // Vibrant game-ready painted look (cobalt-teal back, warm coral-gold midband, pearly belly)
  const fishReefColor = makeFishTexture(512, 256, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#145a8c');
    grad.addColorStop(0.22, '#1f99a8');
    grad.addColorStop(0.45, '#f0a642');
    grad.addColorStop(0.68, '#ffda8e');
    grad.addColorStop(1.0, '#f4f7f5');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle sunlit vertical reef bars
    for (let x = 155; x < 440; x += 58) {
      const bar = ctx.createLinearGradient(x - 16, 0, x + 16, 0);
      bar.addColorStop(0, 'rgba(18, 58, 92, 0)');
      bar.addColorStop(0.5, 'rgba(18, 58, 92, 0.30)');
      bar.addColorStop(1, 'rgba(18, 58, 92, 0)');
      ctx.fillStyle = bar;
      ctx.fillRect(x - 16, 0, 32, h * 0.78);
    }

    // Subtle golden dorsal rim
    const dorsal = ctx.createLinearGradient(0, 0, 0, 34);
    dorsal.addColorStop(0, 'rgba(255, 210, 95, 0.72)');
    dorsal.addColorStop(1, 'rgba(255, 210, 95, 0)');
    ctx.fillStyle = dorsal;
    ctx.fillRect(100, 0, 412, 34);

    // Speckled pearlescent scale highlights
    drawScalesOverlay(ctx, w, h, 28, 13, 'rgba(24, 58, 72, 0.22)', 'rgba(255, 245, 215, 0.42)');
    drawGillAndMouth(ctx, w, h, 'rgba(18, 40, 56, 0.75)', 'rgba(255, 232, 185, 0.6)');
    drawFishEye(ctx, w * 0.13, h * 0.43, 21, '#e89d2a', '#fff0a6');
  });

  // 10. Translucent Rayed Fin Texture + Alpha (256×256)
  // U runs outward from fin root (0) to scalloped tip (1); V runs across fin rays.
  const [ffCanvas, ffCtx] = makeCanvas(256, 256);
  ffCtx.clearRect(0, 0, 256, 256);
  const finGrad = ffCtx.createLinearGradient(0, 0, 256, 0);
  finGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.90)');
  finGrad.addColorStop(0.45, 'rgba(230, 246, 255, 0.62)');
  finGrad.addColorStop(0.86, 'rgba(205, 238, 250, 0.36)');
  finGrad.addColorStop(1.0, 'rgba(205, 238, 250, 0.0)');
  ffCtx.fillStyle = finGrad;
  ffCtx.fillRect(0, 0, 256, 256);

  // Delicate radiating bony fin spines
  const rayCount = 15;
  for (let i = 0; i <= rayCount; i++) {
    const t = i / rayCount;
    const y0 = 32 + t * 192;
    const y1 = 8 + t * 240;
    ffCtx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ffCtx.lineWidth = i === 0 || i === rayCount ? 5 : 2.2;
    ffCtx.beginPath();
    ffCtx.moveTo(0, y0);
    ffCtx.quadraticCurveTo(130, (y0 + y1) * 0.5, 248, y1);
    ffCtx.stroke();

    ffCtx.strokeStyle = 'rgba(90, 140, 165, 0.35)';
    ffCtx.lineWidth = 1.4;
    ffCtx.beginPath();
    ffCtx.moveTo(0, y0 + 2);
    ffCtx.quadraticCurveTo(130, (y0 + y1) * 0.5 + 2, 248, y1 + 2);
    ffCtx.stroke();
  }
  const fishFinAlpha = new THREE.CanvasTexture(ffCanvas);
  fishFinAlpha.colorSpace = THREE.SRGBColorSpace;
  fishFinAlpha.anisotropy = maxAnisotropy;

  // 11. Mesopelagic Lanternfish texture with cyan photophores (512×256)
  const lanternfishColor = makeFishTexture(512, 256, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#0c1824');
    grad.addColorStop(0.35, '#25425e');
    grad.addColorStop(0.62, '#6d94b0');
    grad.addColorStop(1.0, '#3a5d78');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    drawScalesOverlay(ctx, w, h, 30, 14, 'rgba(10, 22, 34, 0.3)', 'rgba(190, 235, 255, 0.28)');

    // Row of bioluminescent photophore dots along the ventral belly
    for (let x = 140; x < 480; x += 26) {
      const py = 188 + Math.sin(x * 0.025) * 14;
      const glow = ctx.createRadialGradient(x, py, 1, x, py, 11);
      glow.addColorStop(0, 'rgba(195, 255, 255, 1)');
      glow.addColorStop(0.45, 'rgba(42, 214, 255, 0.72)');
      glow.addColorStop(1, 'rgba(42, 214, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, py, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    drawGillAndMouth(ctx, w, h, 'rgba(8, 16, 26, 0.85)', 'rgba(165, 220, 245, 0.38)');
    drawFishEye(ctx, w * 0.135, h * 0.44, 28, '#387ea8', '#a8eeff');
  });

  // 12. Abyssal Anglerfish leathery mottled skin texture (512×256)
  const anglerfishColor = makeFishTexture(512, 256, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1c1522');
    grad.addColorStop(0.5, '#2b2030');
    grad.addColorStop(1, '#120d16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 420; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = 4 + Math.random() * 24;
      ctx.fillStyle =
        i % 4 === 0
          ? 'rgba(72, 52, 74, 0.25)'
          : i % 5 === 0
            ? 'rgba(12, 8, 15, 0.35)'
            : 'rgba(110, 128, 142, 0.10)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle pale sensory lateral line pores
    for (let x = 80; x < 460; x += 28) {
      ctx.fillStyle = 'rgba(130, 215, 215, 0.35)';
      ctx.beginPath();
      ctx.arc(x, 120 + Math.sin(x * 0.04) * 18, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 13. Hadal Snailfish translucent rosy skin texture (512×256)
  const snailfishColor = makeFishTexture(512, 256, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#e3bcc7');
    grad.addColorStop(0.42, '#f2d9e1');
    grad.addColorStop(0.7, '#d9aebc');
    grad.addColorStop(1, '#f4e3e8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle chevron myotome muscle striations visible through gelatinous skin
    ctx.strokeStyle = 'rgba(168, 98, 118, 0.22)';
    ctx.lineWidth = 4;
    for (let x = 140; x < 490; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x - 10, 36);
      ctx.lineTo(x + 8, 128);
      ctx.lineTo(x - 10, 220);
      ctx.stroke();
    }
  });

  // 14. Humpback Whale mottled slate skin + throat pleats + barnacles (512×512)
  const whaleSkinColor = makeFishTexture(512, 512, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#1e2c38');
    grad.addColorStop(0.55, '#2b3e4f');
    grad.addColorStop(0.72, '#8fa6b8');
    grad.addColorStop(1.0, '#d8e3ec');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Ventral pleated grooves on underside
    ctx.strokeStyle = 'rgba(28, 44, 58, 0.45)';
    ctx.lineWidth = 3;
    for (let y = h * 0.7; y < h; y += 11) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Mottled marbling & barnacle speckles
    for (let i = 0; i < 320; i++) {
      ctx.fillStyle =
        i % 3 === 0 ? 'rgba(180, 200, 215, 0.16)' : 'rgba(18, 28, 36, 0.22)';
      ctx.beginPath();
      ctx.ellipse(
        Math.random() * w,
        Math.random() * h * 0.75,
        4 + Math.random() * 20,
        2 + Math.random() * 8,
        Math.random() * 0.6,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  });

  // 15. Sea Turtle hexagonal scute carapace texture (512×512)
  const turtleShellColor = makeFishTexture(512, 512, maxAnisotropy, (ctx, w, h) => {
    ctx.fillStyle = '#2d3b27';
    ctx.fillRect(0, 0, w, h);
    const hexR = 46;
    const hexH = Math.sqrt(3) * hexR;
    for (let row = -1; row < h / hexH + 2; row++) {
      for (let col = -1; col < w / (hexR * 1.5) + 2; col++) {
        const cx = col * hexR * 1.5;
        const cy = row * hexH + (col % 2 === 0 ? 0 : hexH * 0.5);
        const sg = ctx.createRadialGradient(cx - 6, cy - 6, 4, cx, cy, hexR);
        sg.addColorStop(0, '#807043');
        sg.addColorStop(0.55, '#4e5432');
        sg.addColorStop(0.92, '#242b1c');
        sg.addColorStop(1, '#181c12');
        ctx.fillStyle = sg;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (Math.PI / 3) * k;
          const px = cx + Math.cos(a) * (hexR - 3);
          const py = cy + Math.sin(a) * (hexR - 3);
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(205, 195, 150, 0.25)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  });

  // 16. Oceanic Manta Ray dorsal chevron pattern (512×512)
  const mantaColor = makeFishTexture(512, 512, maxAnisotropy, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#101a26');
    grad.addColorStop(0.5, '#192a3b');
    grad.addColorStop(1, '#0c1520');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Iconic pale shoulder chevron markings
    ctx.fillStyle = 'rgba(210, 228, 240, 0.52)';
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h * 0.22);
    ctx.quadraticCurveTo(w * 0.36, h * 0.32, w * 0.44, h * 0.45);
    ctx.quadraticCurveTo(w * 0.30, h * 0.44, w * 0.12, h * 0.32);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w * 0.82, h * 0.22);
    ctx.quadraticCurveTo(w * 0.64, h * 0.32, w * 0.56, h * 0.45);
    ctx.quadraticCurveTo(w * 0.70, h * 0.44, w * 0.88, h * 0.32);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 450; i++) {
      ctx.fillStyle = 'rgba(220, 236, 245, 0.08)';
      ctx.beginPath();
      ctx.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  return {
    softParticle,
    rockBump,
    rockColor,
    sandBump,
    organicBump,
    wreckColor,
    lensDirt,
    fishScaleBump,
    fishMackerelColor,
    fishReefColor,
    fishTunaColor,
    fishFinAlpha,
    lanternfishColor,
    anglerfishColor,
    snailfishColor,
    whaleSkinColor,
    turtleShellColor,
    mantaColor,
    dispose: () => {
      softParticle.dispose();
      rockBump.dispose();
      rockColor.dispose();
      sandBump.dispose();
      organicBump.dispose();
      wreckColor.dispose();
      lensDirt.dispose();
      fishScaleBump.dispose();
      fishMackerelColor.dispose();
      fishReefColor.dispose();
      fishTunaColor.dispose();
      fishFinAlpha.dispose();
      lanternfishColor.dispose();
      anglerfishColor.dispose();
      snailfishColor.dispose();
      whaleSkinColor.dispose();
      turtleShellColor.dispose();
      mantaColor.dispose();
    },
  };
}
