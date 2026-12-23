// Quality presets (ARCHITECTURE §10, §13). Medium is the budgeted target.
import type { QualityLevel } from './types';

export interface QualitySettings {
  level: QualityLevel;
  pixelRatioCap: number;
  pixelRatioScale: number;
  /** Samples per pixel of the world's picture (its edges). */
  samples: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Shadow coverage: far edge of the camera-frustum slice fitted by the shadow camera (m). */
  shadowDistance: number;
  shadowRadius: number;
  /** The glow of what is truly bright (post/postFx.ts). */
  bloom: boolean;
  /** Contrast-adaptive sharpening of the finished picture (0 = none beyond what an enlarged one gets). */
  sharpen: number;
  /** Terrain quadtree: finest level (8 = 62.5 m nodes), split factor and draw distance. */
  terrainMaxLevel: number;
  terrainSplit: number;
  terrainDistance: number;
  terrainCacheNodes: number;
  /** Time-sliced generation budget per frame (ms). */
  generationBudgetMs: number;
  /** Vegetation LOD band edges (m) and grass radius. */
  vegNear: number;
  vegMid: number;
  vegFar: number;
  vegGrass: number;
  /** Max instances per (band, kind) before thinning. */
  vegMaxPerKind: number;
  /** Triangle cap for one (band, kind) instanced mesh (safety net against heavy kits). */
  vegKindTris: number;
  /** Full building assets within this distance (subject to the draw-call budget). */
  buildingDetail: number;
  buildingDrawBudget: number;
  /** Crop instances radius around the camera and cap. */
  cropRadius: number;
  cropMax: number;
  /** Triangle cap for all crop instances together. */
  cropTris: number;
  /** Strip surfaces visible up to (m). */
  stripDistance: number;
  /** Road ribbon tiles are built within this radius (ribbons themselves fade out by 230 m). */
  roadRadius: number;
  /** Weather particle counts. */
  rainDrops: number;
  snowFlakes: number;
}

const BASE: Omit<QualitySettings, 'level'> = {
  // native resolution on the common 125-150 % laptop displays (1.25 rendered a 150 % screen at 83 % and the whole image went soft)
  pixelRatioCap: 1.5,
  pixelRatioScale: 1,
  samples: 4,
  shadows: true,
  shadowMapSize: 1536,
  shadowDistance: 80,
  shadowRadius: 1, // (three r186 PCF: a radius of 2.5-3 texels at these map sizes wipes every shadow out; 1 is soft and whole)
  bloom: false,
  sharpen: 0,
  terrainMaxLevel: 9,
  terrainSplit: 1.38,
  terrainDistance: 7000,
  terrainCacheNodes: 410,
  generationBudgetMs: 3,
  vegNear: 86,
  vegMid: 340,
  vegFar: 1250,
  vegGrass: 45,
  vegMaxPerKind: 60000,
  vegKindTris: 300000,
  buildingDetail: 1600,
  buildingDrawBudget: 205,
  cropRadius: 70,
  cropMax: 22000,
  cropTris: 520000,
  stripDistance: 3200,
  roadRadius: 450,
  rainDrops: 7000,
  snowFlakes: 6000,
};

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: {
    ...BASE, level: 'low',
    pixelRatioCap: 1, pixelRatioScale: 0.8, samples: 2, shadows: false,
    terrainMaxLevel: 8, terrainSplit: 1.25, terrainDistance: 3800, terrainCacheNodes: 300, generationBudgetMs: 3,
    vegNear: 50, vegMid: 195, vegFar: 710, vegGrass: 14, vegMaxPerKind: 20000, vegKindTris: 120000,
    buildingDetail: 700, buildingDrawBudget: 140, cropRadius: 35, cropMax: 6000, cropTris: 200000, stripDistance: 1800, roadRadius: 400,
    rainDrops: 3000, snowFlakes: 2500,
  },
  medium: { ...BASE, level: 'medium', samples: 2, bloom: true, shadowMapSize: 2048 },
  high: {
    ...BASE, level: 'high',
    pixelRatioCap: 2, shadowMapSize: 3072, sharpen: 0.35, shadowDistance: 190, shadowRadius: 1, bloom: true,
    terrainSplit: 2.0, terrainDistance: 9500, terrainCacheNodes: 900, generationBudgetMs: 5,
    vegNear: 160, vegMid: 650, vegFar: 2400, vegGrass: 70, vegMaxPerKind: 120000, vegKindTris: 500000,
    buildingDetail: 2200, buildingDrawBudget: 380, cropRadius: 100, cropMax: 40000, cropTris: 1100000, stripDistance: 4500, roadRadius: 450,
    rainDrops: 10000, snowFlakes: 9000,
  },
};
