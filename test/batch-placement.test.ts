import { describe, it, expect } from "vitest";
import {
  generateBatchPlacements,
  type PlacementBounds,
} from "../src/batch-placement.js";

const bounds: PlacementBounds = { x: 0, y: 0, width: 400, height: 300 };

describe("generateBatchPlacements", () => {
  // ── Grid strategy ──────────────────────────────────────────────────────

  describe("grid strategy", () => {
    it("returns requested count", () => {
      const result = generateBatchPlacements("star", 9, "grid", bounds);
      expect(result).toHaveLength(9);
    });

    it("places items within bounds", () => {
      const result = generateBatchPlacements("star", 16, "grid", bounds);
      for (const p of result) {
        expect(p.x).toBeGreaterThanOrEqual(bounds.x);
        expect(p.x).toBeLessThanOrEqual(bounds.x + bounds.width);
        expect(p.y).toBeGreaterThanOrEqual(bounds.y);
        expect(p.y).toBeLessThanOrEqual(bounds.y + bounds.height);
      }
    });

    it("uses default rotation=0 and scale=1", () => {
      const result = generateBatchPlacements("star", 4, "grid", bounds);
      for (const p of result) {
        expect(p.rotation).toBe(0);
        expect(p.scale).toBe(1);
      }
    });

    it("applies custom rotation and scale ranges", () => {
      const result = generateBatchPlacements("star", 10, "grid", bounds, {
        minRotation: 0.5,
        maxRotation: 1.0,
        minScale: 0.5,
        maxScale: 2.0,
      });
      for (const p of result) {
        expect(p.rotation).toBeGreaterThanOrEqual(0.5);
        expect(p.rotation).toBeLessThanOrEqual(1.0);
        expect(p.scale).toBeGreaterThanOrEqual(0.5);
        expect(p.scale).toBeLessThanOrEqual(2.0);
      }
    });

    it("handles count=1", () => {
      const result = generateBatchPlacements("star", 1, "grid", bounds);
      expect(result).toHaveLength(1);
    });
  });

  // ── Random strategy ────────────────────────────────────────────────────

  describe("random strategy", () => {
    it("returns requested count", () => {
      const result = generateBatchPlacements("dot", 20, "random", bounds);
      expect(result).toHaveLength(20);
    });

    it("places items within bounds", () => {
      const result = generateBatchPlacements("dot", 50, "random", bounds);
      for (const p of result) {
        expect(p.x).toBeGreaterThanOrEqual(bounds.x);
        expect(p.x).toBeLessThanOrEqual(bounds.x + bounds.width);
        expect(p.y).toBeGreaterThanOrEqual(bounds.y);
        expect(p.y).toBeLessThanOrEqual(bounds.y + bounds.height);
      }
    });

    it("is deterministic with same seed", () => {
      const a = generateBatchPlacements("dot", 10, "random", bounds, { seed: 42 });
      const b = generateBatchPlacements("dot", 10, "random", bounds, { seed: 42 });
      expect(a).toEqual(b);
    });

    it("differs with different seed", () => {
      const a = generateBatchPlacements("dot", 10, "random", bounds, { seed: 1 });
      const b = generateBatchPlacements("dot", 10, "random", bounds, { seed: 2 });
      expect(a).not.toEqual(b);
    });
  });

  // ── Along-path strategy ────────────────────────────────────────────────

  describe("along-path strategy", () => {
    const pathPoints = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];

    it("returns requested count", () => {
      const result = generateBatchPlacements("arrow", 5, "along-path", bounds, {
        pathPoints,
      });
      expect(result).toHaveLength(5);
    });

    it("first point is at path start", () => {
      const result = generateBatchPlacements("arrow", 3, "along-path", bounds, {
        pathPoints,
      });
      expect(result[0].x).toBeCloseTo(0);
      expect(result[0].y).toBeCloseTo(0);
    });

    it("last point is at path end", () => {
      const result = generateBatchPlacements("arrow", 3, "along-path", bounds, {
        pathPoints,
      });
      expect(result[2].x).toBeCloseTo(100);
      expect(result[2].y).toBeCloseTo(100);
    });

    it("distributes evenly along path", () => {
      const result = generateBatchPlacements("arrow", 3, "along-path", bounds, {
        pathPoints,
      });
      // Middle point should be at the bend (100, 0)
      expect(result[1].x).toBeCloseTo(100);
      expect(result[1].y).toBeCloseTo(0);
    });

    it("handles single path point", () => {
      const result = generateBatchPlacements("arrow", 3, "along-path", bounds, {
        pathPoints: [{ x: 50, y: 50 }],
      });
      expect(result).toHaveLength(3);
      for (const p of result) {
        expect(p.x).toBe(50);
        expect(p.y).toBe(50);
      }
    });

    it("returns empty for empty path", () => {
      const result = generateBatchPlacements("arrow", 3, "along-path", bounds, {
        pathPoints: [],
      });
      expect(result).toHaveLength(0);
    });

    it("returns empty for no pathPoints option", () => {
      const result = generateBatchPlacements("arrow", 3, "along-path", bounds);
      expect(result).toHaveLength(0);
    });

    it("handles count=1 (places at start)", () => {
      const result = generateBatchPlacements("arrow", 1, "along-path", bounds, {
        pathPoints,
      });
      expect(result).toHaveLength(1);
      expect(result[0].x).toBeCloseTo(0);
      expect(result[0].y).toBeCloseTo(0);
    });
  });

  // ── Edge cases ─────────────────────────────────────────────────────────

  describe("edge cases", () => {
    it("returns empty array for count=0", () => {
      expect(generateBatchPlacements("star", 0, "grid", bounds)).toEqual([]);
    });

    it("returns empty array for negative count", () => {
      expect(generateBatchPlacements("star", -5, "grid", bounds)).toEqual([]);
    });

    it("throws for unknown strategy", () => {
      expect(() =>
        generateBatchPlacements("star", 5, "spiral" as "grid", bounds),
      ).toThrow("Unknown placement strategy");
    });

    it("respects offset bounds", () => {
      const offsetBounds: PlacementBounds = { x: 100, y: 200, width: 50, height: 50 };
      const result = generateBatchPlacements("star", 10, "random", offsetBounds, { seed: 99 });
      for (const p of result) {
        expect(p.x).toBeGreaterThanOrEqual(100);
        expect(p.x).toBeLessThanOrEqual(150);
        expect(p.y).toBeGreaterThanOrEqual(200);
        expect(p.y).toBeLessThanOrEqual(250);
      }
    });
  });
});
