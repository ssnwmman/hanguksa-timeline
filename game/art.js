// Code-drawn art in the art bible palette: steel desk, kraft scrapbook page with water rings,
// warm fluorescent key light from upper left, and 오 선배 drawn like a newspaper illustration.
(() => {
  const P = {
    kraft: '#d9c39a', news: '#efe3c4', ink: '#2b2620', seal: '#b3362b', thread: '#c4302b',
    stain: '#9c7a4a', blue: '#2f4a6b', steel: '#5d6658', green: '#3d6b45',
  };
  // Deterministic grain so the desk does not shimmer between frames.
  function grainTile(base, alpha, seed) {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, 160, 160);
    let s = seed;
    const r = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r() < 0.5 ? `rgba(43,38,32,${alpha * r()})` : `rgba(255,246,224,${alpha * r()})`;
      g.fillRect(r() * 160, r() * 160, 1 + r() * 2, 1);
    }
    for (let i = 0; i < 40; i++) { // paper fibres
      g.strokeStyle = `rgba(43,38,32,${alpha * 0.6})`; g.lineWidth = 0.6;
      const x = r() * 160, y = r() * 160; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r() * 14 - 7, y + r() * 6 - 3); g.stroke();
    }
    return c;
  }
  let deskTile, kraftTile;
  function ring(g, x, y, r, a) {
    g.save(); g.strokeStyle = `rgba(156,122,74,${a})`; g.lineWidth = r * 0.08;
    g.beginPath(); g.ellipse(x, y, r, r * 0.92, 0.3, 0.2, Math.PI * 1.85); g.stroke();
    g.lineWidth = r * 0.03; g.beginPath(); g.ellipse(x + 2, y + 1, r * 0.86, r * 0.8, 0.3, 0, Math.PI * 2); g.stroke(); g.restore();
  }

  function drawDesk(g, W, H, page, now) {
    deskTile ??= grainTile(P.steel, 0.16, 7);
    kraftTile ??= grainTile(P.kraft, 0.12, 11);
    g.fillStyle = g.createPattern(deskTile, 'repeat'); g.fillRect(0, 0, W, H);
    // desk seam lines
    g.strokeStyle = 'rgba(43,38,32,.25)'; g.lineWidth = 2;
    for (let y = 0; y < H; y += 220) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); g.stroke(); }
    if (page) {
      const { x, y, w, h } = page;
      g.save();
      g.shadowColor = 'rgba(30,26,20,.45)'; g.shadowBlur = 24; g.shadowOffsetX = 8; g.shadowOffsetY = 10;
      g.fillStyle = g.createPattern(kraftTile, 'repeat'); g.fillRect(x, y, w, h);
      g.restore();
      // binding holes on the spine side
      g.fillStyle = 'rgba(43,38,32,.55)';
      for (let yy = y + 40; yy < y + h - 20; yy += 90) { g.beginPath(); g.arc(x + 14, yy, 5, 0, Math.PI * 2); g.fill(); }
      ring(g, x + w * 0.82, y + h * 0.18, Math.min(70, w * 0.16), 0.35);
      ring(g, x + w * 0.2, y + h * 0.72, Math.min(48, w * 0.11), 0.25);
    }
    // warm fluorescent key light from upper left, falling off to lower right
    const L = g.createLinearGradient(0, 0, W, H);
    L.addColorStop(0, 'rgba(255,246,224,.22)'); L.addColorStop(0.55, 'rgba(255,246,224,0)'); L.addColorStop(1, 'rgba(20,18,14,.28)');
    g.fillStyle = L; g.fillRect(0, 0, W, H);
    // paper dust drifting through the lamp light (stops when motion is reduced: now = 0)
    g.fillStyle = 'rgba(255,246,224,.38)';
    for (let i = 0; i < 26; i++) {
      const sx = (i * 0.618034) % 1, sy = (i * 0.754878) % 1, sp = 6 + (i % 5) * 3;
      const x = ((sx * W + now * sp / 1000) % (W + 20)) - 10;
      const y = ((sy * H - now * sp / 2400) % H + H) % H + Math.sin(now / 900 + i) * 6;
      g.beginPath(); g.arc(x, y, 1.2 + (i % 3) * 0.7, 0, Math.PI * 2); g.fill();
    }
  }

  // 오 선배: half-length figure, pen-illustration line, glasses, rolled sleeves.
  function drawSenior(g, cx, base, size, pose, t) {
    const s = size / 100;
    const bob = pose === 'clap' ? Math.sin(t / 90) * 3 : pose === 'up' ? -6 : 0;
    g.save(); g.translate(cx, base + bob * s); g.scale(s, s);
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = P.ink; g.lineWidth = 2.2;
    // shoulders / shirt
    g.fillStyle = '#e9e1cf';
    g.beginPath(); g.moveTo(-46, 0); g.quadraticCurveTo(-44, -40, -16, -48); g.lineTo(16, -48); g.quadraticCurveTo(44, -40, 46, 0); g.closePath(); g.fill(); g.stroke();
    // necktie
    g.fillStyle = P.blue; g.beginPath(); g.moveTo(-4, -46); g.lineTo(4, -46); g.lineTo(7, -14); g.lineTo(0, -6); g.lineTo(-7, -14); g.closePath(); g.fill(); g.stroke();
    // head
    g.fillStyle = '#e8cfa8';
    g.beginPath(); g.ellipse(0, -72, 21, 25, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    // hair
    g.fillStyle = P.ink; g.beginPath(); g.moveTo(-21, -76); g.quadraticCurveTo(-18, -100, 4, -98); g.quadraticCurveTo(22, -96, 21, -78); g.quadraticCurveTo(8, -88, -21, -76); g.fill();
    // glasses
    g.lineWidth = 1.8; g.strokeRect(-15, -76, 12, 9); g.strokeRect(3, -76, 12, 9); g.beginPath(); g.moveTo(-3, -72); g.lineTo(3, -72); g.stroke();
    // mouth by pose
    g.beginPath();
    if (pose === 'wrong') { g.arc(0, -56, 4, 0, Math.PI * 2); }
    else if (pose === 'clap' || pose === 'up') { g.arc(0, -60, 6, 0.15 * Math.PI, 0.85 * Math.PI); }
    else { g.moveTo(-5, -57); g.lineTo(5, -57); }
    g.stroke();
    // arms
    g.lineWidth = 2.2; g.fillStyle = '#e9e1cf';
    if (pose === 'clap') {
      const k = Math.abs(Math.sin(t / 90)) * 6;
      g.beginPath(); g.moveTo(-38, -30); g.quadraticCurveTo(-22, -10, -6 - k, -36); g.stroke();
      g.beginPath(); g.moveTo(38, -30); g.quadraticCurveTo(22, -10, 6 + k, -36); g.stroke();
      g.fillStyle = '#e8cfa8'; g.beginPath(); g.arc(-6 - k, -38, 5, 0, 7); g.arc(6 + k, -38, 5, 0, 7); g.fill();
    } else if (pose === 'wrong') {
      g.beginPath(); g.moveTo(34, -30); g.quadraticCurveTo(40, -60, 18, -78); g.stroke(); // hand to glasses
      g.fillStyle = '#e8cfa8'; g.beginPath(); g.arc(17, -78, 5, 0, 7); g.fill();
    } else {
      g.beginPath(); g.moveTo(-38, -30); g.lineTo(-40, 0); g.moveTo(38, -30); g.lineTo(40, 0); g.stroke();
    }
    g.restore();
  }

  window.HKArt = { P, drawDesk, drawSenior };
})();
