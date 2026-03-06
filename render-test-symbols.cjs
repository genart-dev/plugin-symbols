/**
 * Symbol Plugin — Visual Render Test
 *
 * Fetches real icons from Iconify via @genart-dev/symbols, then renders them
 * through the symbol layer rendering pipeline. Demonstrates:
 *   Row 0: Phosphor icons (fill style) — cat, tree, sun, heart, star, mountains
 *   Row 1: Lucide icons (stroke style) — anchor, house, flower, cloud, waves, arrow-left
 *   Row 2: Tabler icons — butterfly, planet, campfire, sailboat, kayak, wave-square
 *   Row 3: Layer features — fill override, stroke override, no-aspect-preserve,
 *          wide viewBox, tall viewBox, multi-icon composition
 *
 * Output: test-renders/symbol-layer.png
 * Requires: network access to api.iconify.design
 */
const { createCanvas } = require("canvas");
const fs   = require("fs");
const path = require("path");

const { fetchAndParseIcon } = require("../symbols/dist/index.cjs");

// ---------------------------------------------------------------------------
// Layout constants
// ---------------------------------------------------------------------------
const CW = 240;
const CH = 200;
const LABEL_H = 34;
const PAD = 8;
const COLS = 6;
const ROWS = 4;
const W = COLS * CW + (COLS + 1) * PAD;
const H = ROWS * (CH + LABEL_H) + (ROWS + 1) * PAD;

const outDir = path.join(__dirname, "test-renders");
fs.mkdirSync(outDir, { recursive: true });

// ---------------------------------------------------------------------------
// Canvas helpers
// ---------------------------------------------------------------------------

function cellBounds(col, row) {
  const x = PAD + col * (CW + PAD);
  const y = PAD + row * (CH + LABEL_H + PAD) + LABEL_H;
  return { x, y, width: CW, height: CH };
}

function drawLabel(ctx, col, row, title, subtitle) {
  const x = PAD + col * (CW + PAD);
  const y = PAD + row * (CH + LABEL_H + PAD);
  ctx.fillStyle = "#aaaaaa";
  ctx.font = "bold 12px sans-serif";
  ctx.fillText(title, x + 6, y + 14);
  ctx.fillStyle = "#666666";
  ctx.font = "10px sans-serif";
  ctx.fillText(subtitle, x + 6, y + 28);
}

function cellBackground(ctx, b) {
  ctx.fillStyle = "#1a1a2e";
  ctx.fillRect(b.x, b.y, b.width, b.height);
  ctx.strokeStyle = "#333344";
  ctx.lineWidth = 0.5;
  ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.width - 1, b.height - 1);
}

// ---------------------------------------------------------------------------
// SVG path utilities (node-canvas lacks Path2D)
// Adapted from @genart-dev/symbols render-test-iconify.cjs
// ---------------------------------------------------------------------------

function arcToBeziers(ctx, x1, y1, rx, ry, largeArc, sweep, x2, y2) {
  if (x1 === x2 && y1 === y2) return;
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = dx, y1p = dy;
  let rxSq = rx * rx, rySq = ry * ry;
  const x1pSq = x1p * x1p, y1pSq = y1p * y1p;
  let lambda = x1pSq / rxSq + y1pSq / rySq;
  if (lambda > 1) { const s = Math.sqrt(lambda); rx *= s; ry *= s; rxSq = rx*rx; rySq = ry*ry; }
  const num = rxSq * rySq - rxSq * y1pSq - rySq * x1pSq;
  const den = rxSq * y1pSq + rySq * x1pSq;
  const sq = Math.sqrt(Math.max(0, num / den));
  const sign = largeArc === sweep ? -1 : 1;
  const cxp = sign * sq * (rx * y1p / ry);
  const cyp = sign * sq * (-ry * x1p / rx);
  const cx = (x1 + x2) / 2 + cxp, cy = (y1 + y2) / 2 + cyp;
  function angle(ux, uy, vx, vy) {
    const n = Math.sqrt(ux*ux + uy*uy) * Math.sqrt(vx*vx + vy*vy);
    let a = Math.acos(Math.max(-1, Math.min(1, (ux*vx + uy*vy) / n)));
    if (ux*vy - uy*vx < 0) a = -a;
    return a;
  }
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dtheta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dtheta > 0) dtheta -= 2 * Math.PI;
  if (sweep && dtheta < 0) dtheta += 2 * Math.PI;
  const segs = Math.ceil(Math.abs(dtheta) / (Math.PI / 2));
  const dt = dtheta / segs;
  const alpha = (4 / 3) * Math.tan(dt / 4);
  let t = theta1;
  for (let s = 0; s < segs; s++) {
    const cosT = Math.cos(t), sinT = Math.sin(t);
    const cosT2 = Math.cos(t + dt), sinT2 = Math.sin(t + dt);
    ctx.bezierCurveTo(
      cx + rx * cosT - alpha * ry * sinT, cy + ry * sinT + alpha * rx * cosT,
      cx + rx * cosT2 + alpha * ry * sinT2, cy + ry * sinT2 - alpha * rx * cosT2,
      cx + rx * cosT2, cy + ry * sinT2,
    );
    t += dt;
  }
}

function applyPathToCtx(ctx, d) {
  const cmds = d.match(/[MmLlHhVvCcSsQqTtAaZz][^MmLlHhVvCcSsQqTtAaZz]*/g) || [];
  let cx = 0, cy = 0, mx = 0, my = 0, lx2 = 0, ly2 = 0, lastCmd = "";
  const nums = (str) =>
    (str.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || []).map(Number);
  ctx.beginPath();
  for (const cmd of cmds) {
    const type = cmd[0], upper = type.toUpperCase(), rel = type !== upper;
    const args = nums(cmd.slice(1));
    if (upper !== "C" && upper !== "S") { lx2 = cx; ly2 = cy; }
    switch (upper) {
      case "M":
        for (let i = 0; i < args.length; i += 2) {
          const x = rel ? cx + args[i] : args[i], y = rel ? cy + args[i+1] : args[i+1];
          if (i === 0) { ctx.moveTo(x, y); mx = x; my = y; } else ctx.lineTo(x, y);
          cx = x; cy = y;
        } break;
      case "L":
        for (let i = 0; i < args.length; i += 2) {
          const x = rel ? cx + args[i] : args[i], y = rel ? cy + args[i+1] : args[i+1];
          ctx.lineTo(x, y); cx = x; cy = y;
        } break;
      case "H":
        for (let i = 0; i < args.length; i++) { const x = rel ? cx + args[i] : args[i]; ctx.lineTo(x, cy); cx = x; } break;
      case "V":
        for (let i = 0; i < args.length; i++) { const y = rel ? cy + args[i] : args[i]; ctx.lineTo(cx, y); cy = y; } break;
      case "C":
        for (let i = 0; i < args.length; i += 6) {
          const [x1,y1,x2,y2,x,y] = rel
            ? [cx+args[i],cy+args[i+1],cx+args[i+2],cy+args[i+3],cx+args[i+4],cy+args[i+5]]
            : args.slice(i, i+6);
          ctx.bezierCurveTo(x1,y1,x2,y2,x,y); lx2 = x2; ly2 = y2; cx = x; cy = y;
        } break;
      case "S":
        for (let i = 0; i < args.length; i += 4) {
          const x2 = rel ? cx+args[i] : args[i], y2 = rel ? cy+args[i+1] : args[i+1];
          const x = rel ? cx+args[i+2] : args[i+2], y = rel ? cy+args[i+3] : args[i+3];
          const x1 = (lastCmd==="C"||lastCmd==="S") ? 2*cx-lx2 : cx;
          const y1 = (lastCmd==="C"||lastCmd==="S") ? 2*cy-ly2 : cy;
          ctx.bezierCurveTo(x1,y1,x2,y2,x,y); lx2 = x2; ly2 = y2; cx = x; cy = y;
        } break;
      case "Q":
        for (let i = 0; i < args.length; i += 4) {
          const [x1,y1,x,y] = rel
            ? [cx+args[i],cy+args[i+1],cx+args[i+2],cy+args[i+3]]
            : args.slice(i, i+4);
          ctx.quadraticCurveTo(x1,y1,x,y); cx = x; cy = y;
        } break;
      case "A":
        for (let i = 0; i < args.length; i += 7) {
          const arx = Math.abs(args[i]), ary = Math.abs(args[i+1]);
          const la = args[i+3], sw = args[i+4];
          const ex = rel ? cx+args[i+5] : args[i+5], ey = rel ? cy+args[i+6] : args[i+6];
          if (arx === 0 || ary === 0) ctx.lineTo(ex, ey);
          else arcToBeziers(ctx, cx, cy, arx, ary, la, sw, ex, ey);
          cx = ex; cy = ey;
        } break;
      case "T":
        for (let i = 0; i < args.length; i += 2) {
          const x = rel ? cx+args[i] : args[i], y = rel ? cy+args[i+1] : args[i+1];
          ctx.quadraticCurveTo(cx, cy, x, y); cx = x; cy = y;
        } break;
      case "Z":
        ctx.closePath(); cx = mx; cy = my; break;
    }
    lastCmd = upper;
  }
}

// ---------------------------------------------------------------------------
// Symbol renderer (mirrors symbolLayerType.render logic)
// ---------------------------------------------------------------------------

function renderSymbol(ctx, iconData, bounds, opts = {}) {
  const { fillOverride, strokeOverride, preserveAspect = true } = opts;
  const paths = iconData.paths;
  if (!paths || paths.length === 0) return;

  const vb = iconData.viewBox.split(/\s+/).map(Number);
  const vbX = vb[0] || 0, vbY = vb[1] || 0, vbW = vb[2] || 24, vbH = vb[3] || 24;

  let scaleX = bounds.width / vbW, scaleY = bounds.height / vbH;
  let offsetX = 0, offsetY = 0;

  if (preserveAspect) {
    const u = Math.min(scaleX, scaleY);
    offsetX = (bounds.width - vbW * u) / 2;
    offsetY = (bounds.height - vbH * u) / 2;
    scaleX = u; scaleY = u;
  }

  ctx.save();
  ctx.translate(bounds.x + offsetX - vbX * scaleX, bounds.y + offsetY - vbY * scaleY);
  ctx.scale(scaleX, scaleY);

  for (const p of paths) {
    applyPathToCtx(ctx, p.d);
    const hasFill = p.fill && p.fill !== "none";
    const hasStroke = p.stroke && p.stroke !== "none";

    if (hasFill || (!hasStroke && !hasFill)) {
      ctx.fillStyle = fillOverride || p.fill || "#cccccc";
      ctx.fill("evenodd");
    }
    if (hasStroke || strokeOverride) {
      ctx.strokeStyle = strokeOverride || p.stroke || "#cccccc";
      ctx.lineWidth = (p.strokeWidth || 2) / Math.max(scaleX, scaleY);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderCell(ctx, col, row, title, subtitle, iconData, opts) {
  const b = cellBounds(col, row);
  cellBackground(ctx, b);
  drawLabel(ctx, col, row, title, subtitle);
  const inset = 16;
  renderSymbol(ctx, iconData, {
    x: b.x + inset, y: b.y + inset,
    width: b.width - inset * 2, height: b.height - inset * 2,
  }, opts);
}

// ---------------------------------------------------------------------------
// Main — fetch icons then render
// ---------------------------------------------------------------------------

const PHOSPHOR = ["ph:cat", "ph:tree", "ph:sun", "ph:heart", "ph:star", "ph:mountains"];
const LUCIDE = ["lucide:anchor", "lucide:house", "lucide:flower", "lucide:cloud", "lucide:waves", "lucide:arrow-left"];
const TABLER = ["tabler:butterfly", "tabler:planet", "tabler:campfire", "tabler:sailboat", "tabler:kayak", "tabler:wave-square"];

async function fetchAll(ids) {
  const results = [];
  for (const id of ids) {
    process.stdout.write(`  ${id}... `);
    try {
      const data = await fetchAndParseIcon(id);
      results.push(data);
      process.stdout.write(`ok (${data.paths.length} paths)\n`);
    } catch (err) {
      process.stdout.write(`FAIL: ${err.message}\n`);
      results.push(null);
    }
  }
  return results;
}

async function main() {
  console.log(`Fetching icons from Iconify API...`);

  const ph = await fetchAll(PHOSPHOR);
  const lu = await fetchAll(LUCIDE);
  const tb = await fetchAll(TABLER);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#0d0d1a";
  ctx.fillRect(0, 0, W, H);

  // Default fill/stroke for dark background (icons often have #000 fill or stroke)
  const lightFill = { fillOverride: "#e0e0e0" };
  const lightStroke = { strokeOverride: "#e0e0e0" };

  // ─── Row 0: Phosphor (fill style) ────────────────────────────────────────
  for (let i = 0; i < COLS; i++) {
    if (!ph[i]) continue;
    renderCell(ctx, i, 0, ph[i].name, `${PHOSPHOR[i]} (fill)`, ph[i], lightFill);
  }

  // ─── Row 1: Lucide (stroke style) ────────────────────────────────────────
  for (let i = 0; i < COLS; i++) {
    if (!lu[i]) continue;
    renderCell(ctx, i, 1, lu[i].name, `${LUCIDE[i]} (stroke)`, lu[i], lightStroke);
  }

  // ─── Row 2: Tabler ───────────────────────────────────────────────────────
  for (let i = 0; i < COLS; i++) {
    if (!tb[i]) continue;
    renderCell(ctx, i, 2, tb[i].name, `${TABLER[i]}`, tb[i], lightStroke);
  }

  // ─── Row 3: Layer features ────────────────────────────────────────────────

  // Fill override — red cat
  if (ph[0]) {
    renderCell(ctx, 0, 3, "Fill Override", "fillOverride: #e74c3c", ph[0], { fillOverride: "#e74c3c" });
  }

  // Stroke override — green anchor
  if (lu[0]) {
    renderCell(ctx, 1, 3, "Stroke Override", "strokeOverride: #27ae60", lu[0], { strokeOverride: "#27ae60" });
  }

  // No aspect preserve — star stretched
  if (ph[4]) {
    renderCell(ctx, 2, 3, "No Aspect Preserve", "star stretched to fill", ph[4], { preserveAspect: false });
  }

  // Fill override — blue house
  if (lu[1]) {
    renderCell(ctx, 3, 3, "Blue Fill Override", "fillOverride: #2980b9", lu[1], { fillOverride: "#2980b9" });
  }

  // Stroke override — gold butterfly
  if (tb[0]) {
    renderCell(ctx, 4, 3, "Gold Stroke", "strokeOverride: #f1c40f", tb[0], { strokeOverride: "#f1c40f" });
  }

  // Fill override — purple sun
  if (ph[2]) {
    renderCell(ctx, 5, 3, "Purple Fill", "fillOverride: #9b59b6", ph[2], { fillOverride: "#9b59b6" });
  }

  // Write output
  const outPath = path.join(outDir, "symbol-layer.png");
  const buf = canvas.toBuffer("image/png");
  fs.writeFileSync(outPath, buf);
  console.log(`\nWrote ${outPath} (${W}x${H}, ${(buf.length / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
