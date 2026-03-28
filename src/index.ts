import type { DesignPlugin, PluginContext } from "@genart-dev/core";
import { symbolLayerType } from "./symbol-layer.js";
import { symbolMcpTools } from "./symbol-tools.js";

const symbolsPlugin: DesignPlugin = {
  id: "symbols",
  name: "Symbols & Icons",
  version: "0.2.0",
  tier: "free",
  description:
    "Vector symbol library with Iconify integration. Search, fetch, and place symbols on the design canvas or embed in algorithms.",
  layerTypes: [symbolLayerType],
  tools: [],
  exportHandlers: [],
  mcpTools: symbolMcpTools,
  async initialize(_context: PluginContext): Promise<void> {},
  dispose(): void {},
};

export default symbolsPlugin;
export { symbolsPlugin };
export { symbolLayerType };
export { symbolMcpTools };
export {
  generateBatchPlacements,
  type PlacementBounds,
  type Placement,
  type PlacementStrategy,
  type BatchPlacementOptions,
} from "./batch-placement.js";
