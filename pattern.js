/**
 * Shared brick pattern generator.
 * Returns an offscreen canvas with the filled pattern.
 */
async function generatePatternCanvas(pattern, size = 2000, opts = {}) {
  const GAP = 2; // grout line width
  const VIEWPORT = size;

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
  if (!imgs.length) throw new Error("No images in pattern");

  // Build variants (0° and 90°)
  const variants = imgs.flatMap(img => [
    { img, w: img.naturalWidth, h: img.naturalHeight },
    { img, w: img.naturalHeight, h: img.naturalWidth }
  ]);

  // Create offscreen canvas = visible viewport only
  const off = document.createElement("canvas");
  off.width = VIEWPORT;
  off.height = VIEWPORT;
  const ctx = off.getContext("2d");

  // Fill grout background
  ctx.fillStyle = pattern.background || "#ccc";
  ctx.fillRect(0, 0, VIEWPORT, VIEWPORT);

  // Simple tiling row-by-row to avoid gaps
  let y = 0;
  while (y < VIEWPORT) {
    let x = 0;
    while (x < VIEWPORT) {
      const choice = variants[Math.floor(Math.random() * variants.length)];
      const bw = choice.w;
      const bh = choice.h;

      ctx.drawImage(
        choice.img,
        x + GAP / 2,
        y + GAP / 2,
        bw - GAP,
        bh - GAP
      );

      x += bw;
    }
    y += variants[0].h; // assume base brick height
  }

  return off;
}
