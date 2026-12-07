// core/chat-graph-adapter.js — Đầu nối rút-cắm duy nhất cho động cơ đồ thị hội thoại (Spec 064).
import { createOzStateGraph } from './oz-state-graph.js';

const FORBIDDEN_BACKENDS = new Set(['mastra', '@mastra/core', 'mastra-core']);

/** Tạo đầu nối chuẩn hóa OZ_CHAT_GRAPH_BACKEND ('oz-native' | 'langgraph-js'), cấm cứng Mastra. */
export function createChatGraphAdapter({
  backend = process.env.OZ_CHAT_GRAPH_BACKEND || 'oz-native',
  externalRunner = null,
  ...graphOpts
} = {}) {
  const mode = String(backend || 'oz-native').trim().toLowerCase();
  if (FORBIDDEN_BACKENDS.has(mode) || mode.includes('mastra')) {
    throw new Error('OZ_TECH_RADAR_FORBIDDEN_BACKEND: Mastra bị cấm theo Tech Radar OZ do mang telemetry posthog-node');
  }
  if (mode === 'langgraph-js') {
    if (typeof externalRunner?.runTurn !== 'function') {
      throw new Error('LANGGRAPH_RUNNER_REQUIRED: cần truyền externalRunner hợp lệ cho backend langgraph-js trong lõi 0-dep');
    }
    return { backend: mode, runTurn: externalRunner.runTurn, getCheckpoint: externalRunner.getCheckpoint || (() => null) };
  }
  const graph = createOzStateGraph(graphOpts);
  return {
    backend: 'oz-native',
    runTurn: graph.runTurn,
    getCheckpoint: graph.getCheckpoint,
  };
}
