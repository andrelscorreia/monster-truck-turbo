const THREE = window.THREE;

export function applyTextureColorspace(tex, maxAniso = 4) {
  if ('colorSpace' in tex && THREE.SRGBColorSpace) {
    tex.colorSpace = THREE.SRGBColorSpace;
  } else if (THREE.sRGBEncoding) {
    tex.encoding = THREE.sRGBEncoding;
  }
  tex.anisotropy = Math.max(1, maxAniso);
  return tex;
}

export function createDirtArenaTexture(maxAniso = 4) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#7c5636';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 4 + Math.random() * 22;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(105, 70, 42, 0.24)' : 'rgba(155, 112, 72, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(54, 35, 20, 0.25)';
  ctx.lineWidth = 10;
  for (let t = 0; t < 10; t++) {
    const x0 = (t * 53) % 512;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.bezierCurveTo(x0 + 30, 170, x0 - 30, 340, x0 + 14, 512);
    ctx.stroke();
  }

  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(40,25,14,0.28)' : 'rgba(210,175,130,0.18)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 12);
  return applyTextureColorspace(tex, maxAniso);
}

export function createTireTreadTexture(maxAniso = 4) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#1e2126';
  ctx.fillRect(0, 0, 256, 512);

  for (let y = -20; y < 530; y += 36) {
    ctx.fillStyle = '#2d323a';
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(120, y + 18);
    ctx.lineTo(120, y + 32);
    ctx.lineTo(12, y + 14);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(244, y + 18);
    ctx.lineTo(136, y + 36);
    ctx.lineTo(136, y + 50);
    ctx.lineTo(244, y + 32);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(155, 110, 68, 0.25)';
    ctx.fillRect(16, y + 15, 224, 3);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  return applyTextureColorspace(tex, maxAniso);
}

export function createBannerTexture(label, bgHex, accentHex, maxAniso = 4) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 118, 512, 10);

  ctx.font = '900 48px "Barlow Condensed", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, 256, 66);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return applyTextureColorspace(tex, maxAniso);
}

export function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.72)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
