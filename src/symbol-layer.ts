import type {
  LayerTypeDefinition,
  LayerPropertySchema,
  LayerProperties,
  LayerBounds,
  RenderResources,
} from "@genart-dev/core";
interface SymbolPath {
  readonly d: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly role?: string;
}

const SYMBOL_PROPERTIES: LayerPropertySchema[] = [
  { key: "symbolId",        label: "Symbol ID",        type: "string",  default: "",           group: "symbol" },
  { key: "iconifyId",       label: "Iconify ID",       type: "string",  default: "",           group: "symbol" },
  { key: "viewBox",         label: "ViewBox",          type: "string",  default: "0 0 24 24",  group: "symbol" },
  { key: "paths",           label: "Paths (JSON)",     type: "string",  default: "[]",         group: "data" },
  { key: "fillOverride",    label: "Fill Override",    type: "string",  default: "",           group: "appearance" },
  { key: "strokeOverride",  label: "Stroke Override",  type: "string",  default: "",           group: "appearance" },
  { key: "preserveAspect",  label: "Preserve Aspect",  type: "boolean", default: true,         group: "layout" },
];

export const symbolLayerType: LayerTypeDefinition = {
  typeId: "symbols:symbol",
  displayName: "Symbol",
  icon: "symbol",
  category: "image",
  properties: SYMBOL_PROPERTIES,
  propertyEditorId: "symbols:symbol-editor",

  createDefault(): LayerProperties {
    return {
      symbolId: "",
      iconifyId: "",
      viewBox: "0 0 24 24",
      paths: "[]",
      fillOverride: "",
      strokeOverride: "",
      preserveAspect: true,
    };
  },

  render(
    properties: LayerProperties,
    ctx: CanvasRenderingContext2D,
    bounds: LayerBounds,
    _resources: RenderResources,
  ): void {
    const pathsJson = String(properties.paths ?? "[]");
    let paths: SymbolPath[];
    try {
      paths = JSON.parse(pathsJson) as SymbolPath[];
    } catch {
      return;
    }
    if (paths.length === 0) return;

    const viewBoxStr = String(properties.viewBox ?? "0 0 24 24");
    const vb = viewBoxStr.split(/\s+/).map(Number);
    const vbX = vb[0] ?? 0;
    const vbY = vb[1] ?? 0;
    const vbW = vb[2] ?? 24;
    const vbH = vb[3] ?? 24;

    const preserveAspect = Boolean(properties.preserveAspect ?? true);
    const fillOverride = String(properties.fillOverride ?? "") || undefined;
    const strokeOverride = String(properties.strokeOverride ?? "") || undefined;

    let scaleX = bounds.width / vbW;
    let scaleY = bounds.height / vbH;

    let offsetX = 0;
    let offsetY = 0;

    if (preserveAspect) {
      const uniformScale = Math.min(scaleX, scaleY);
      offsetX = (bounds.width - vbW * uniformScale) / 2;
      offsetY = (bounds.height - vbH * uniformScale) / 2;
      scaleX = uniformScale;
      scaleY = uniformScale;
    }

    ctx.save();
    ctx.translate(bounds.x + offsetX - vbX * scaleX, bounds.y + offsetY - vbY * scaleY);
    ctx.scale(scaleX, scaleY);

    for (const p of paths) {
      const path = new Path2D(p.d);
      if (p.fill !== "none") {
        ctx.fillStyle = fillOverride ?? p.fill ?? "#000000";
        ctx.fill(path);
      }
      if (p.stroke || strokeOverride) {
        ctx.strokeStyle = strokeOverride ?? p.stroke ?? "#000000";
        ctx.lineWidth = (p.strokeWidth ?? 1) / Math.max(scaleX, scaleY);
        ctx.stroke(path);
      }
    }

    ctx.restore();
  },

  validate(): null { return null; },
};
