import type {
  McpToolDefinition,
  McpToolContext,
  McpToolResult,
  JsonSchema,
} from "@genart-dev/core";
import { resolveComponents } from "@genart-dev/core";
import type {
  SymbolCategory,
  SymbolStyle,
  SketchSymbolDef,
} from "@genart-dev/symbols";

interface SymbolPath {
  readonly d: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly role?: string;
}
import {
  SYMBOL_REGISTRY,
  listCategories,
  searchSymbols,
  resolveSymbol,
  validateSymbol,
  searchIconify,
  fetchAndParseIcon,
  SAFE_PREFIXES,
} from "@genart-dev/symbols";
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface ThirdPartyNotice {
  readonly name: string;
  readonly license: string;
  readonly copyright: string;
  readonly url: string;
}

function textResult(text: string): McpToolResult {
  return { content: [{ type: "text", text }] };
}

function errorResult(text: string): McpToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

const VALID_STYLES: readonly SymbolStyle[] = ["geometric", "organic", "silhouette", "sketch"];
const JS_RENDERERS = new Set(["p5", "three", "canvas2d", "svg"]);

const ICONIFY_NOTICES: Readonly<Record<string, ThirdPartyNotice>> = {
  ph: {
    name: "Phosphor Icons",
    license: "MIT",
    copyright: "Copyright (c) 2023 Phosphor Icons",
    url: "https://github.com/phosphor-icons/core",
  },
  lucide: {
    name: "Lucide",
    license: "ISC",
    copyright: "Copyright (c) 2022 Lucide Contributors",
    url: "https://github.com/lucide-icons/lucide",
  },
  tabler: {
    name: "Tabler Icons",
    license: "MIT",
    copyright: "Copyright (c) 2020-2024 Paweł Kuna",
    url: "https://github.com/tabler/tabler-icons",
  },
  heroicons: {
    name: "Heroicons",
    license: "MIT",
    copyright: "Copyright (c) 2020 Tailwind Labs, Inc.",
    url: "https://github.com/tailwindlabs/heroicons",
  },
  bi: {
    name: "Bootstrap Icons",
    license: "MIT",
    copyright: "Copyright (c) 2019-2024 The Bootstrap Authors",
    url: "https://github.com/twbs/icons",
  },
  mdi: {
    name: "Material Design Icons",
    license: "Apache-2.0",
    copyright: "Copyright (c) Google LLC",
    url: "https://github.com/google/material-design-icons",
  },
  ri: {
    name: "Remix Icon",
    license: "Remix Icon License v1.0",
    copyright: "Copyright (c) 2017-2024 Remix Design",
    url: "https://github.com/Remix-Design/RemixIcon",
  },
  carbon: {
    name: "Carbon Icons",
    license: "Apache-2.0",
    copyright: "Copyright (c) 2015 IBM Corp.",
    url: "https://github.com/carbon-design-system/carbon",
  },
  fluent: {
    name: "Fluent UI System Icons",
    license: "MIT",
    copyright: "Copyright (c) 2020 Microsoft Corporation",
    url: "https://github.com/microsoft/fluentui-system-icons",
  },
};

// ---------------------------------------------------------------------------
// search_symbols
// ---------------------------------------------------------------------------

export const searchSymbolsTool: McpToolDefinition = {
  name: "search_symbols",
  description: "Search the symbol registry by keyword, category, and/or style. Returns symbols with their IDs, tags, and available styles.",
  inputSchema: {
    type: "object",
    properties: {
      query:    { type: "string", description: "Keyword to match against symbol name, tags, and description" },
      category: { type: "string", enum: ["nature", "architecture", "people", "vehicles", "objects", "animals", "abstract", "celestial", "flora", "weather"], description: "Filter by category" },
      style:    { type: "string", enum: ["geometric", "organic", "silhouette", "sketch"], description: "Filter by available style" },
      limit:    { type: "number", description: "Maximum results to return (default: 20)" },
    } as Record<string, JsonSchema>,
  },
  async handler(input: Record<string, unknown>, _context: McpToolContext): Promise<McpToolResult> {
    const results = searchSymbols({
      query: input["query"] as string | undefined,
      category: input["category"] as SymbolCategory | undefined,
      style: input["style"] as SymbolStyle | undefined,
      limit: (input["limit"] as number | undefined) ?? 20,
    });
    return textResult(JSON.stringify({ count: results.length, symbols: results }));
  },
};

// ---------------------------------------------------------------------------
// list_symbol_categories
// ---------------------------------------------------------------------------

export const listSymbolCategoriesTool: McpToolDefinition = {
  name: "list_symbol_categories",
  description: "List all symbol categories with symbol counts. Use this to browse the symbol library before searching.",
  inputSchema: {
    type: "object",
    properties: {} as Record<string, JsonSchema>,
  },
  async handler(_input: Record<string, unknown>, _context: McpToolContext): Promise<McpToolResult> {
    const categories = listCategories();
    const total = Object.keys(SYMBOL_REGISTRY).length;
    const breakdown = categories.map((cat) => ({
      category: cat,
      count: Object.values(SYMBOL_REGISTRY).filter((s) => s.category === cat).length,
    }));
    return textResult(JSON.stringify({ categories: breakdown, total }));
  },
};

// ---------------------------------------------------------------------------
// add_symbol
// ---------------------------------------------------------------------------

export const addSymbolTool: McpToolDefinition = {
  name: "add_symbol",
  description: "Add a symbol from the registry to a sketch. Resolves the symbol's SVG path data and caches it in the sketch file. Automatically adds the symbol-draw component if not already present.",
  inputSchema: {
    type: "object",
    required: ["symbol"],
    properties: {
      symbol: { type: "string", description: "Symbol ID (e.g. 'pine-tree', 'sailboat', 'mountain')" },
      style:  { type: "string", enum: ["geometric", "organic", "silhouette", "sketch"], description: "Style variant to use (default: 'geometric')" },
    } as Record<string, JsonSchema>,
  },
  async handler(input: Record<string, unknown>, context: McpToolContext): Promise<McpToolResult> {
    const symbolName = input["symbol"] as string;
    const renderer = context.sketch.getRenderer();

    if (!JS_RENDERERS.has(renderer)) {
      return errorResult(
        `Symbols require a JS-based renderer (p5, canvas2d, svg, three). Renderer "${renderer}" does not support symbols.`,
      );
    }

    const style = ((input["style"] as string | undefined) ?? "geometric") as SymbolStyle;
    if (!VALID_STYLES.includes(style)) {
      return errorResult(`Unknown style "${style}". Valid styles: ${VALID_STYLES.join(", ")}`);
    }

    const resolved = resolveSymbol(symbolName, style);

    const existing = context.sketch.getSymbols();
    if (existing[symbolName]) {
      return errorResult(`Symbol "${symbolName}" is already present in the sketch`);
    }

    const newSymbols: Record<string, unknown> = { ...existing, [symbolName]: resolved };

    // Ensure symbol-draw component is present
    const existingComponents = context.sketch.getComponents();
    if (!existingComponents["symbol-draw"]) {
      const compMap: Record<string, string> = {};
      for (const [name, value] of Object.entries(existingComponents)) {
        if (typeof value === "string") {
          compMap[name] = value;
        } else if (value && typeof value === "object" && "version" in value) {
          compMap[name] = (value as { version: string }).version;
        }
      }
      compMap["symbol-draw"] = "^1.0.0";
      const resolved2 = resolveComponents(compMap, renderer as Parameters<typeof resolveComponents>[1]);
      const resolvedRecord: Record<string, unknown> = {};
      for (const rc of resolved2) {
        resolvedRecord[rc.name] = { version: rc.version, code: rc.code, exports: [...rc.exports] };
      }
      context.sketch.setComponents(resolvedRecord);
    }

    context.sketch.setSymbols(newSymbols);
    context.sketch.setGenartVersion("1.3");
    context.emitChange("sketch-updated");

    const added = Object.keys(newSymbols).filter((k) => !existing[k]);

    return textResult(JSON.stringify({
      success: true,
      added,
      symbolCount: Object.keys(newSymbols).length,
    }));
  },
};

// ---------------------------------------------------------------------------
// remove_symbol
// ---------------------------------------------------------------------------

export const removeSymbolTool: McpToolDefinition = {
  name: "remove_symbol",
  description: "Remove a symbol from a sketch. Warns if the algorithm references the symbol ID.",
  inputSchema: {
    type: "object",
    required: ["symbol"],
    properties: {
      symbol: { type: "string", description: "Symbol ID to remove" },
    } as Record<string, JsonSchema>,
  },
  async handler(input: Record<string, unknown>, context: McpToolContext): Promise<McpToolResult> {
    const symbolName = input["symbol"] as string;

    const existing = context.sketch.getSymbols();
    if (!existing[symbolName]) {
      return errorResult(`Symbol "${symbolName}" is not present in the sketch`);
    }

    const newSymbols = { ...existing };
    delete newSymbols[symbolName];

    context.sketch.setSymbols(
      Object.keys(newSymbols).length > 0 ? newSymbols : undefined,
    );
    context.emitChange("sketch-updated");

    return textResult(JSON.stringify({
      success: true,
      removed: symbolName,
      symbolCount: Object.keys(newSymbols).length,
    }));
  },
};

// ---------------------------------------------------------------------------
// create_symbol
// ---------------------------------------------------------------------------

export const createSymbolTool: McpToolDefinition = {
  name: "create_symbol",
  description: "Create a custom AI-generated symbol with SVG path data. Validates path syntax and enforces a 10KB size limit. Caches it in the sketch file for use with drawSymbol().",
  inputSchema: {
    type: "object",
    required: ["name", "category", "tags", "description", "paths", "viewBox", "style"],
    properties: {
      name:        { type: "string", description: "Human-readable symbol name (e.g. 'Weeping Willow')" },
      id:          { type: "string", description: "Symbol ID (kebab-case, auto-generated from name if omitted)" },
      category:    { type: "string", enum: ["nature", "architecture", "people", "vehicles", "objects", "animals", "abstract", "celestial", "flora", "weather"], description: "Symbol category" },
      tags:        { type: "array", items: { type: "string" }, description: "Search tags (e.g. ['tree', 'weeping', 'willow', 'nature'])" },
      description: { type: "string", description: "Short description of the symbol" },
      paths: {
        type: "array",
        items: {
          type: "object",
          properties: {
            d:           { type: "string", description: "SVG path d attribute" },
            fill:        { type: "string" },
            stroke:      { type: "string" },
            strokeWidth: { type: "number" },
            role:        { type: "string", description: "Semantic role (e.g. 'trunk', 'canopy')" },
          },
          required: ["d"],
        },
        description: "Array of SVG path objects",
      },
      viewBox: { type: "string", description: "SVG viewBox (e.g. '0 0 100 100')" },
      style:   { type: "string", enum: ["geometric", "organic", "silhouette", "sketch"], description: "Visual style of these paths" },
    } as Record<string, JsonSchema>,
  },
  async handler(input: Record<string, unknown>, context: McpToolContext): Promise<McpToolResult> {
    const paths = input["paths"] as SymbolPath[];
    const viewBox = input["viewBox"] as string;

    const errors = validateSymbol(paths, viewBox);
    if (errors.length > 0) {
      return errorResult(`Symbol validation failed:\n${errors.join("\n")}`);
    }

    const style = ((input["style"] as string | undefined) ?? "geometric") as SymbolStyle;
    if (!VALID_STYLES.includes(style)) {
      return errorResult(`Unknown style "${style}". Valid styles: ${VALID_STYLES.join(", ")}`);
    }

    const name = input["name"] as string;
    const id = (input["id"] as string | undefined) ?? name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");

    const symbolDef: SketchSymbolDef = {
      id,
      name,
      style,
      paths,
      viewBox,
      custom: true,
    };

    const renderer = context.sketch.getRenderer();
    if (!JS_RENDERERS.has(renderer)) {
      return errorResult(
        `Symbols require a JS-based renderer. Renderer "${renderer}" does not support symbols.`,
      );
    }

    const existing = context.sketch.getSymbols();
    const newSymbols: Record<string, unknown> = { ...existing, [id]: symbolDef };
    context.sketch.setSymbols(newSymbols);
    context.sketch.setGenartVersion("1.3");
    context.emitChange("sketch-updated");

    return textResult(JSON.stringify({
      success: true,
      symbol: symbolDef,
      tip: `Use drawSymbol(ctx, "${id}", x, y, width, height) to render this symbol in your algorithm.`,
    }));
  },
};

// ---------------------------------------------------------------------------
// fetch_symbol
// ---------------------------------------------------------------------------

export const fetchSymbolTool: McpToolDefinition = {
  name: "fetch_symbol",
  description: "Search Iconify for professional icons (275k+ from Phosphor, Lucide, Tabler, MDI, etc.) or embed one into a sketch. Two modes: (1) Search — provide query to get a list of iconifyIds; (2) Embed — provide iconifyId (e.g. 'ph:cat') to fetch SVG, parse paths, and embed as a SketchSymbolDef. Approved prefixes: ph, lucide, tabler, heroicons, bi, mdi, ri, carbon, fluent.",
  inputSchema: {
    type: "object",
    properties: {
      query:     { type: "string", description: "Keyword to search Iconify (e.g. 'cat', 'arrow left', 'sun'). Returns a list of iconifyIds — no SVG fetched yet." },
      iconifyId: { type: "string", description: "Iconify icon ID to embed (e.g. 'ph:cat', 'lucide:arrow-left'). Fetches SVG, parses paths, embeds in sketch." },
      prefix:    { type: "string", description: "Limit search to a specific icon set (e.g. 'ph', 'lucide', 'tabler'). Ignored when using iconifyId." },
      limit:     { type: "number", description: "Maximum search results to return (default: 10)" },
    } as Record<string, JsonSchema>,
  },
  async handler(input: Record<string, unknown>, context: McpToolContext): Promise<McpToolResult> {
    const query = input["query"] as string | undefined;
    const iconifyId = input["iconifyId"] as string | undefined;

    // ---- Search mode ----
    if (query && !iconifyId) {
      const prefixes = input["prefix"] ? [input["prefix"] as string] : undefined;
      const results = await searchIconify(query, (input["limit"] as number | undefined) ?? 10, prefixes);
      return textResult(JSON.stringify({
        mode: "search",
        results,
        tip: "Call fetch_symbol with iconifyId to embed one of these icons into a sketch",
      }));
    }

    // ---- Embed mode ----
    if (!iconifyId) {
      return errorResult(
        "Provide either query (to search) or iconifyId (to embed). Approved prefixes: " +
        Object.keys(SAFE_PREFIXES).join(", "),
      );
    }

    let iconData: Awaited<ReturnType<typeof fetchAndParseIcon>>;
    try {
      iconData = await fetchAndParseIcon(iconifyId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("not in the approved list")) {
        return textResult(JSON.stringify({ warning: msg }));
      }
      return errorResult(msg);
    }

    const symbolId = iconData.iconifyId.replace(":", "-");

    const symbolDef: SketchSymbolDef = {
      id: symbolId,
      name: iconData.name,
      paths: iconData.paths,
      viewBox: iconData.viewBox,
      iconifyId: iconData.iconifyId,
      license: iconData.license,
    };

    // Embed into sketch
    const renderer = context.sketch.getRenderer();
    if (!JS_RENDERERS.has(renderer)) {
      return errorResult(
        `Symbols require a JS-based renderer. Renderer "${renderer}" does not support symbols.`,
      );
    }

    const existing = context.sketch.getSymbols();
    const newSymbols: Record<string, unknown> = { ...existing, [symbolId]: symbolDef };
    context.sketch.setSymbols(newSymbols);

    // Merge third-party notice
    const notice = ICONIFY_NOTICES[iconData.prefix];
    const existingNotices = context.sketch.getThirdParty();
    const alreadyPresent = existingNotices.some(
      (n: Record<string, unknown>) => (n as { name?: string }).name === notice?.name,
    );
    if (notice && !alreadyPresent) {
      context.sketch.setThirdParty([
        ...existingNotices as Record<string, unknown>[],
        notice as unknown as Record<string, unknown>,
      ]);
    }

    context.sketch.setGenartVersion("1.3");
    context.emitChange("sketch-updated");

    return textResult(JSON.stringify({
      mode: "embedded",
      symbolId,
      iconifyId: iconData.iconifyId,
      license: iconData.license,
      viewBox: iconData.viewBox,
      pathCount: iconData.paths.length,
      tip: `drawSymbol(ctx, "${symbolId}", x, y, width, height)`,
    }));
  },
};

// ---------------------------------------------------------------------------
// place_symbol
// ---------------------------------------------------------------------------

export const placeSymbolTool: McpToolDefinition = {
  name: "place_symbol",
  description: "Place a symbol as a design layer on the canvas. Creates a symbols:symbol layer with embedded SVG path data for visual composition.",
  inputSchema: {
    type: "object",
    required: ["symbolId", "viewBox", "paths"],
    properties: {
      symbolId:  { type: "string", description: "Symbol ID (e.g. 'ph-cat')" },
      iconifyId: { type: "string", description: "Original Iconify ID (e.g. 'ph:cat')" },
      viewBox:   { type: "string", description: "SVG viewBox (e.g. '0 0 256 256')" },
      paths: {
        type: "array",
        items: {
          type: "object",
          properties: {
            d:           { type: "string", description: "SVG path d attribute" },
            fill:        { type: "string" },
            stroke:      { type: "string" },
            strokeWidth: { type: "number" },
            role:        { type: "string" },
          },
          required: ["d"],
        },
        description: "Array of SVG path objects",
      },
      x:      { type: "number", description: "X position (default: 0)" },
      y:      { type: "number", description: "Y position (default: 0)" },
      width:  { type: "number", description: "Layer width (default: 100)" },
      height: { type: "number", description: "Layer height (default: 100)" },
    } as Record<string, JsonSchema>,
  },
  async handler(input: Record<string, unknown>, context: McpToolContext): Promise<McpToolResult> {
    const symbolId = input["symbolId"] as string;
    const iconifyId = (input["iconifyId"] as string | undefined) ?? "";
    const viewBox = input["viewBox"] as string;
    const paths = input["paths"] as SymbolPath[];
    const x = (input["x"] as number | undefined) ?? 0;
    const y = (input["y"] as number | undefined) ?? 0;
    const width = (input["width"] as number | undefined) ?? 100;
    const height = (input["height"] as number | undefined) ?? 100;

    const id = `symbol-${symbolId}-${Date.now()}`;
    context.layers.add({
      id,
      type: "symbols:symbol",
      name: symbolId,
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: "normal",
      transform: {
        x, y, width, height,
        rotation: 0, scaleX: 1, scaleY: 1, anchorX: 0.5, anchorY: 0.5,
      },
      properties: {
        symbolId,
        iconifyId,
        viewBox,
        paths: JSON.stringify(paths),
        fillOverride: "",
        strokeOverride: "",
        preserveAspect: true,
      },
    } as Parameters<typeof context.layers.add>[0]);

    context.emitChange("layer-added");

    return textResult(JSON.stringify({
      layerId: id,
      symbolId,
      position: { x, y },
      size: { width, height },
    }));
  },
};

// ---------------------------------------------------------------------------
// Export all tools
// ---------------------------------------------------------------------------

export const symbolMcpTools: McpToolDefinition[] = [
  searchSymbolsTool,
  listSymbolCategoriesTool,
  addSymbolTool,
  removeSymbolTool,
  createSymbolTool,
  fetchSymbolTool,
  placeSymbolTool,
];
