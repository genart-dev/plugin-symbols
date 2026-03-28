/**
 * Batch placement utilities for distributing symbols across a region.
 */

/** Bounds rectangle for placement region. */
export interface PlacementBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A single placement result. */
export interface Placement {
  x: number;
  y: number;
  rotation: number;
  scale: number;
}

/** Placement strategy: grid, random, or along-path. */
export type PlacementStrategy = "grid" | "random" | "along-path";

/** Options for along-path strategy. */
export interface PathOptions {
  /** Path points to distribute along. */
  points: Array<{ x: number; y: number }>;
}

/**
 * Options for `generateBatchPlacements`.
 */
export interface BatchPlacementOptions {
  /** Minimum rotation in radians (default 0). */
  minRotation?: number;
  /** Maximum rotation in radians (default 0). */
  maxRotation?: number;
  /** Minimum scale factor (default 1). */
  minScale?: number;
  /** Maximum scale factor (default 1). */
  maxScale?: number;
  /** Seed for deterministic random placement (optional). */
  seed?: number;
  /** Path points for 'along-path' strategy. */
  pathPoints?: Array<{ x: number; y: number }>;
}

/**
 * Simple seeded PRNG (mulberry32).
 */
function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Generate batch placements for a symbol using the given strategy.
 *
 * @param _symbolId - The symbol identifier (reserved for future per-symbol sizing)
 * @param count - Number of placements to generate
 * @param strategy - Placement strategy: 'grid', 'random', or 'along-path'
 * @param bounds - Bounding rectangle for placement
 * @param options - Additional options for rotation, scale, seed, path
 * @returns Array of Placement objects
 */
export function generateBatchPlacements(
  _symbolId: string,
  count: number,
  strategy: PlacementStrategy,
  bounds: PlacementBounds,
  options: BatchPlacementOptions = {},
): Placement[] {
  if (count <= 0) return [];

  const {
    minRotation = 0,
    maxRotation = 0,
    minScale = 1,
    maxScale = 1,
    seed = 12345,
    pathPoints,
  } = options;

  const rng = mulberry32(seed);

  function randomRotation(): number {
    return lerp(minRotation, maxRotation, rng());
  }

  function randomScale(): number {
    return lerp(minScale, maxScale, rng());
  }

  switch (strategy) {
    case "grid":
      return generateGrid(count, bounds, randomRotation, randomScale);
    case "random":
      return generateRandom(count, bounds, rng, randomRotation, randomScale);
    case "along-path":
      return generateAlongPath(count, pathPoints ?? [], randomRotation, randomScale);
    default:
      throw new Error(`Unknown placement strategy: ${strategy}`);
  }
}

function generateGrid(
  count: number,
  bounds: PlacementBounds,
  rotation: () => number,
  scale: () => number,
): Placement[] {
  // Compute grid dimensions that best fill the bounds
  const aspect = bounds.width / bounds.height;
  const cols = Math.max(1, Math.round(Math.sqrt(count * aspect)));
  const rows = Math.max(1, Math.ceil(count / cols));

  const cellW = bounds.width / cols;
  const cellH = bounds.height / rows;

  const placements: Placement[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    placements.push({
      x: bounds.x + cellW * (col + 0.5),
      y: bounds.y + cellH * (row + 0.5),
      rotation: rotation(),
      scale: scale(),
    });
  }
  return placements;
}

function generateRandom(
  count: number,
  bounds: PlacementBounds,
  rng: () => number,
  rotation: () => number,
  scale: () => number,
): Placement[] {
  const placements: Placement[] = [];
  for (let i = 0; i < count; i++) {
    placements.push({
      x: bounds.x + rng() * bounds.width,
      y: bounds.y + rng() * bounds.height,
      rotation: rotation(),
      scale: scale(),
    });
  }
  return placements;
}

function generateAlongPath(
  count: number,
  points: Array<{ x: number; y: number }>,
  rotation: () => number,
  scale: () => number,
): Placement[] {
  if (points.length === 0) return [];
  if (points.length === 1) {
    const p = points[0]!;
    return Array.from({ length: count }, () => ({
      x: p.x,
      y: p.y,
      rotation: rotation(),
      scale: scale(),
    }));
  }

  // Compute cumulative segment lengths
  const segLengths: number[] = [];
  let totalLength = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]!.x - points[i - 1]!.x;
    const dy = points[i]!.y - points[i - 1]!.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    segLengths.push(len);
    totalLength += len;
  }

  if (totalLength === 0) {
    const p = points[0]!;
    return Array.from({ length: count }, () => ({
      x: p.x,
      y: p.y,
      rotation: rotation(),
      scale: scale(),
    }));
  }

  const placements: Placement[] = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const targetDist = t * totalLength;

    // Find the segment
    let accumulated = 0;
    let segIdx = 0;
    for (segIdx = 0; segIdx < segLengths.length; segIdx++) {
      if (accumulated + segLengths[segIdx]! >= targetDist) break;
      accumulated += segLengths[segIdx]!;
    }
    segIdx = Math.min(segIdx, segLengths.length - 1);

    const segStart = points[segIdx]!;
    const segEnd = points[segIdx + 1] ?? segStart;
    const segLen = segLengths[segIdx] ?? 0;
    const localT = segLen > 0 ? (targetDist - accumulated) / segLen : 0;

    placements.push({
      x: segStart.x + (segEnd.x - segStart.x) * localT,
      y: segStart.y + (segEnd.y - segStart.y) * localT,
      rotation: rotation(),
      scale: scale(),
    });
  }

  return placements;
}
