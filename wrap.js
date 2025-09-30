const canvas = document.getElementById("photoCanvas");
const ctx = canvas.getContext("2d");
const photoInput = document.getElementById("photoInput");

const patternControls = document.getElementById("patternControls");
const patternSelect = document.getElementById("patternSelect");
const applyBtn = document.getElementById("applyPattern");

let img = null;
let points = [];
let isClosed = false;

// Load saved patterns
const patterns = JSON.parse(localStorage.getItem("brickPatterns") || "[]");
patterns.forEach((p, i) => {
  const option = document.createElement("option");
  option.value = i;
  option.textContent = p.name;
  patternSelect.appendChild(option);
});

// Upload photo
photoInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    img = new Image();
    img.onload = () => {
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      points = [];
      isClosed = false;
      patternControls.style.display = "none";
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

// Polygon clicks
canvas.addEventListener("mousedown", (e) => {
  if (!img || isClosed) return;
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;

  if (points.length > 2 && Math.hypot(points[0].x - mx, points[0].y - my) < 10) {
    isClosed = true;
    patternControls.style.display = "block";
    draw();
    return;
  }

  points.push({ x: mx, y: my });
  draw();
});

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (img) ctx.drawImage(img, 0, 0);

  if (points.length > 0) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    if (isClosed) ctx.closePath();
    ctx.strokeStyle = "red";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  points.forEach((p) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = "blue";
    ctx.fill();
  });
}

function orderPoints(pts) {
  if (pts.length !== 4) return pts;
  pts = pts.slice();
  pts.sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y));
  const top = pts.slice(0, 2).sort((a, b) => a.x - b.x);
  const bot = pts.slice(2, 4).sort((a, b) => a.x - b.x);
  return [top[0], top[1], bot[1], bot[0]];
}

function drawWarpedQuad(img, sx, sy, sw, sh, quad) {
  const [x0, y0] = quad[0];
  const [x1, y1] = quad[1];
  const [x2, y2] = quad[2];
  const [x3, y3] = quad[3];

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.closePath();
  ctx.clip();

  const dw = x1 - x0;
  const dh = y3 - y0;
  ctx.setTransform(dw / sw, (y1 - y0) / sw, (x3 - x0) / sh, dh / sh, x0, y0);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  ctx.restore();
}

applyBtn.addEventListener("click", async () => {
  if (!isClosed) return alert("Finish selecting area first!");
  if (patternSelect.value === "") return alert("Choose a pattern!");

  const pattern = patterns[patternSelect.value];
  if (!pattern) return;

  // Use the same brick-laying logic as preview.js
  const patCanvas = await renderPatternForWrap(pattern);
  const patImg = new Image();
  patImg.src = patCanvas.toDataURL();
  await new Promise((res) => (patImg.onload = res));

  const dst = orderPoints(points).map((p) => [p.x, p.y]);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(dst[0][0], dst[0][1]);
  for (let i = 1; i < dst.length; i++) ctx.lineTo(dst[i][0], dst[i][1]);
  ctx.closePath();
  ctx.clip();

  const steps = 40; // smoother subdivision
  const cellW = patImg.width / steps;
  const cellH = patImg.height / steps;

  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const sx = i * cellW;
      const sy = j * cellH;

      const t = i / steps, s = (i + 1) / steps;
      const u = j / steps, v = (j + 1) / steps;

      const interp = (a, b, c, d, u, v) => [
        (1 - u) * (1 - v) * a[0] + u * (1 - v) * b[0] + u * v * c[0] + (1 - u) * v * d[0],
        (1 - u) * (1 - v) * a[1] + u * (1 - v) * b[1] + u * v * c[1] + (1 - u) * v * d[1],
      ];

      const p0 = interp(dst[0], dst[1], dst[2], dst[3], t, u);
      const p1 = interp(dst[0], dst[1], dst[2], dst[3], s, u);
      const p2 = interp(dst[0], dst[1], dst[2], dst[3], s, v);
      const p3 = interp(dst[0], dst[1], dst[2], dst[3], t, v);

      drawWarpedQuad(patImg, sx, sy, cellW, cellH, [p0, p1, p2, p3]);
    }
  }

  ctx.restore();
});

async function renderPatternForWrap(pattern) {
  const VIEW_W = 2000;
  const VIEW_H = 2000;
  const OFF_W = 2400;
  const OFF_H = 2400;
  const CELL = 120;

  // Load images
  const imgs = await Promise.all(
    pattern.images.map(
      src =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        })
    )
  );
  if (!imgs.length) return null;

  // Brick shapes
  const bricks = [
    { w: 240, h: 240, cellsW: 2, cellsH: 2 }, // square
    { w: 240, h: 120, cellsW: 2, cellsH: 1 }, // horizontal
    { w: 120, h: 240, cellsW: 1, cellsH: 2 }  // vertical
  ];

  // Setup offscreen canvas
  const offCanvas = document.createElement("canvas");
  offCanvas.width = OFF_W;
  offCanvas.height = OFF_H;
  const offCtx = offCanvas.getContext("2d");

  const gridW = Math.ceil(OFF_W / CELL);
  const gridH = Math.ceil(OFF_H / CELL);
  const grid = Array.from({ length: gridH }, () => Array(gridW).fill(false));

  function canPlace(gx, gy, shape) {
    if (gx + shape.cellsW > gridW || gy + shape.cellsH > gridH) return false;
    for (let y = 0; y < shape.cellsH; y++) {
      for (let x = 0; x < shape.cellsW; x++) {
        if (grid[gy + y][gx + x]) return false;
      }
    }
    return true;
  }

  function occupy(gx, gy, shape) {
    for (let y = 0; y < shape.cellsH; y++) {
      for (let x = 0; x < shape.cellsW; x++) {
        grid[gy + y][gx + x] = true;
      }
    }
  }

  // Draw background if exists
  if (pattern.background) {
    const bgImg = new Image();
    bgImg.src = pattern.background;
    await new Promise(res => bgImg.onload = res);

    const patternFill = offCtx.createPattern(bgImg, "repeat");
    offCtx.fillStyle = patternFill;
    offCtx.fillRect(0, 0, OFF_W, OFF_H);
  }

  const GAP = 2; // grout gap

  // Fill grid row by row
  for (let gy = 0; gy < gridH; gy++) {
    for (let gx = 0; gx < gridW; gx++) {
      if (grid[gy][gx]) continue;

      // Shuffle bricks for randomness
      const shuffled = bricks.sort(() => Math.random() - 0.5);
      let placed = false;

      for (const shape of shuffled) {
        if (canPlace(gx, gy, shape)) {
          occupy(gx, gy, shape);

          const px = gx * CELL;
          const py = gy * CELL;
          const img = imgs[Math.floor(Math.random() * imgs.length)];

          offCtx.drawImage(
            img,
            px + GAP / 2,
            py + GAP / 2,
            shape.w - GAP,
            shape.h - GAP
          );

          placed = true;
          break;
        }
      }

      if (!placed) {
        grid[gy][gx] = true; // mark as filled to avoid loops
      }
    }
  }

  // Create visible viewport canvas
  const visibleCanvas = document.createElement("canvas");
  visibleCanvas.width = VIEW_W;
  visibleCanvas.height = VIEW_H;
  const visibleCtx = visibleCanvas.getContext("2d");

  // Copy center 2000×2000 viewport onto visible canvas
  visibleCtx.drawImage(offCanvas, 0, 0, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);

  return visibleCanvas;
}
