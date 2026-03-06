import { describe, it, expect, vi } from "vitest";
import symbolsPlugin, {
  symbolMcpTools,
  symbolLayerType,
} from "../src/index.js";
import type {
  McpToolContext,
  LayerStackAccessor,
  SketchMutator,
} from "@genart-dev/core";

function makeSketch(): SketchMutator {
  let symbols: Record<string, unknown> = {};
  let components: Record<string, unknown> = {};
  let thirdParty: Record<string, unknown>[] = [];
  let genartVersion = "1.2";

  return {
    getSymbols: () => symbols,
    setSymbols: (s) => { symbols = s ?? {}; },
    getComponents: () => components,
    setComponents: (c) => { components = c; },
    getThirdParty: () => thirdParty,
    setThirdParty: (n) => { thirdParty = n ?? []; },
    getRenderer: () => "canvas2d",
    getGenartVersion: () => genartVersion,
    setGenartVersion: (v) => { genartVersion = v; },
  };
}

function makeContext(overrides?: Partial<{ renderer: string }>): McpToolContext {
  const layers: Array<{ id: string; type: string; properties: Record<string, unknown> }> = [];
  const sketch = makeSketch();
  if (overrides?.renderer) {
    (sketch as { getRenderer: () => string }).getRenderer = () => overrides.renderer!;
  }
  return {
    layers: {
      getAll: () => layers,
      get: (id: string) => layers.find((l) => l.id === id) ?? null,
      add: (l: unknown) => layers.push(l as typeof layers[0]),
      remove: (id: string) => {
        const i = layers.findIndex((l) => l.id === id);
        if (i >= 0) layers.splice(i, 1);
      },
      updateProperties: vi.fn(),
      updateTransform: vi.fn(),
      updateBlend: vi.fn(),
      reorder: vi.fn(),
      duplicate: vi.fn(),
      count: 0,
    } as unknown as LayerStackAccessor,
    sketchState: {
      seed: 42,
      params: {},
      colorPalette: [],
      canvasWidth: 800,
      canvasHeight: 600,
      rendererId: overrides?.renderer ?? "canvas2d",
    },
    sketch,
    canvasWidth: 800,
    canvasHeight: 600,
    resolveAsset: async () => null,
    captureComposite: async () => Buffer.alloc(0),
    emitChange: vi.fn(),
  };
}

function parseResult(result: { content: Array<{ type: string; text?: string }> }) {
  const t = result.content[0];
  if (t?.type === "text" && t.text) return JSON.parse(t.text);
  return null;
}

// ---------------------------------------------------------------------------
// Plugin metadata
// ---------------------------------------------------------------------------

describe("symbolsPlugin", () => {
  it("has correct id and tier", () => {
    expect(symbolsPlugin.id).toBe("symbols");
    expect(symbolsPlugin.tier).toBe("free");
  });

  it("has 1 layer type", () => {
    expect(symbolsPlugin.layerTypes.length).toBe(1);
  });

  it("has 7 MCP tools", () => {
    expect(symbolsPlugin.mcpTools.length).toBe(7);
  });

  it("initialize and dispose run without error", async () => {
    const ctx = { logger: console } as unknown as import("@genart-dev/core").PluginContext;
    await expect(symbolsPlugin.initialize(ctx)).resolves.not.toThrow();
    expect(() => symbolsPlugin.dispose()).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Layer type
// ---------------------------------------------------------------------------

describe("symbolLayerType", () => {
  it("has correct typeId", () => {
    expect(symbolLayerType.typeId).toBe("symbols:symbol");
  });

  it("has image category", () => {
    expect(symbolLayerType.category).toBe("image");
  });

  it("createDefault returns expected defaults", () => {
    const props = symbolLayerType.createDefault();
    expect(props.symbolId).toBe("");
    expect(props.viewBox).toBe("0 0 24 24");
    expect(props.paths).toBe("[]");
    expect(props.preserveAspect).toBe(true);
  });

  it("render no-ops with empty paths", () => {
    const props = symbolLayerType.createDefault();
    const ctx = { save: vi.fn(), restore: vi.fn() } as unknown as CanvasRenderingContext2D;
    expect(() =>
      symbolLayerType.render(
        props,
        ctx,
        { x: 0, y: 0, width: 100, height: 100, rotation: 0, scaleX: 1, scaleY: 1 },
        {} as import("@genart-dev/core").RenderResources,
      ),
    ).not.toThrow();
    expect(ctx.save).not.toHaveBeenCalled();
  });

  it("validate returns null", () => {
    expect(symbolLayerType.validate({})).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// search_symbols
// ---------------------------------------------------------------------------

describe("search_symbols tool", () => {
  const tool = symbolMcpTools.find((t) => t.name === "search_symbols")!;

  it("exists", () => {
    expect(tool).toBeDefined();
  });

  it("returns results array", async () => {
    const ctx = makeContext();
    const result = await tool.handler({}, ctx);
    const data = parseResult(result);
    expect(typeof data.count).toBe("number");
    expect(Array.isArray(data.symbols)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// list_symbol_categories
// ---------------------------------------------------------------------------

describe("list_symbol_categories tool", () => {
  const tool = symbolMcpTools.find((t) => t.name === "list_symbol_categories")!;

  it("returns categories", async () => {
    const ctx = makeContext();
    const result = await tool.handler({}, ctx);
    const data = parseResult(result);
    expect(Array.isArray(data.categories)).toBe(true);
    expect(typeof data.total).toBe("number");
  });
});

// ---------------------------------------------------------------------------
// create_symbol
// ---------------------------------------------------------------------------

describe("create_symbol tool", () => {
  const tool = symbolMcpTools.find((t) => t.name === "create_symbol")!;

  it("creates a valid symbol", async () => {
    const ctx = makeContext();
    const result = await tool.handler({
      name: "Test Star",
      category: "abstract",
      tags: ["star", "test"],
      description: "A test star",
      paths: [{ d: "M 10 10 L 20 20 L 10 20 Z", fill: "#ff0000" }],
      viewBox: "0 0 30 30",
      style: "geometric",
    }, ctx);

    expect(result.isError).not.toBe(true);
    const data = parseResult(result);
    expect(data.success).toBe(true);
    expect(data.symbol.id).toBe("test-star");
    expect(ctx.sketch.getSymbols()["test-star"]).toBeDefined();
  });

  it("rejects invalid renderer", async () => {
    const ctx = makeContext({ renderer: "glsl" });
    const result = await tool.handler({
      name: "Test",
      category: "abstract",
      tags: [],
      description: "test",
      paths: [{ d: "M 0 0 L 10 10" }],
      viewBox: "0 0 10 10",
      style: "geometric",
    }, ctx);
    expect(result.isError).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// remove_symbol
// ---------------------------------------------------------------------------

describe("remove_symbol tool", () => {
  const tool = symbolMcpTools.find((t) => t.name === "remove_symbol")!;

  it("removes an existing symbol", async () => {
    const ctx = makeContext();
    ctx.sketch.setSymbols({ "test-sym": { id: "test-sym", paths: [], viewBox: "0 0 10 10" } });

    const result = await tool.handler({ symbol: "test-sym" }, ctx);
    expect(result.isError).not.toBe(true);
    const data = parseResult(result);
    expect(data.removed).toBe("test-sym");
    expect(ctx.sketch.getSymbols()["test-sym"]).toBeUndefined();
  });

  it("returns error for missing symbol", async () => {
    const ctx = makeContext();
    const result = await tool.handler({ symbol: "nope" }, ctx);
    expect(result.isError).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// place_symbol
// ---------------------------------------------------------------------------

describe("place_symbol tool", () => {
  const tool = symbolMcpTools.find((t) => t.name === "place_symbol")!;

  it("adds a symbol layer to the stack", async () => {
    const ctx = makeContext();
    const result = await tool.handler({
      symbolId: "ph-cat",
      viewBox: "0 0 256 256",
      paths: [{ d: "M 10 10 L 20 20" }],
      x: 50,
      y: 50,
      width: 200,
      height: 200,
    }, ctx);

    expect(result.isError).not.toBe(true);
    const data = parseResult(result);
    expect(data.symbolId).toBe("ph-cat");

    const allLayers = ctx.layers.getAll();
    expect(allLayers.length).toBe(1);
    expect(allLayers[0]?.type).toBe("symbols:symbol");
  });

  it("uses default position and size when omitted", async () => {
    const ctx = makeContext();
    const result = await tool.handler({
      symbolId: "test",
      viewBox: "0 0 24 24",
      paths: [{ d: "M 0 0" }],
    }, ctx);

    const data = parseResult(result);
    expect(data.position).toEqual({ x: 0, y: 0 });
    expect(data.size).toEqual({ width: 100, height: 100 });
  });
});
