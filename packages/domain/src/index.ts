export type * from './types';
export { DEFAULT_TILE, gridToWorld, tileCenter, worldToGrid } from './iso';
export {
  initialCamera,
  officeCenter,
  screenToGrid,
  screenToWorld,
  worldToScreen,
} from './camera/core';
export { pan, recenter, zoomAt, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from './camera/ops';
export { marketingLayout } from './layout/marketing';
export { validateLayout } from './layout/validate';
export { renderLayoutAscii } from './layout/ascii';
export { footprint, isWalkable, reachableFrom, walkability } from './scene/walkability';
export { drawOrder } from './scene/drawOrder';
export { hitTest, silhouette } from './scene/hitTest';
export { findPath } from './path/findPath';
export * from './agents/stateMachine';
export * from './agents/rng';
export * from './agents/selection';
export type * from './agents/types';
export * from './agents/catalog';
export * from './agents/prompt';
export * from './agents/validate';
export { marketingTeam } from './agents/seed';
export {
  CHARACTER_BODY,
  characterSilhouette,
  positionToWorld,
  sceneHitTest,
} from './scene/characterHit';
export { sceneOrder } from './scene/sceneOrder';
export type { CharacterPlacement, SceneHoverTarget, SceneItem } from './scene/sceneOrder';
export * from './agents/usePoints';
export * from './agents/movement';
export * from './agents/autonomy';
export * from './agents/simulation';
export * from './agents/orders';
export { centerOn } from './camera/follow';
// 003 brand kit (contracts/domain-api.md); the field label tables stay internal.
export type * from './brand/types';
export type { NetworkEntry } from './brand/catalog';
export {
  BRAND_LIMITS,
  EMPTY_BRAND_KIT,
  FORMAT_LABELS,
  LANGUAGES,
  NETWORK_FORMATS,
  NETWORKS,
  OBJECTIVES,
} from './brand/catalog';
export { isCanonical, normalizeBrandKit, normalizeHandle } from './brand/normalize';
export { bannedWordWarnings, urlKey, validateBrandKit } from './brand/validate';
export { evaluateCompleteness, firstMissingField, missingLabels } from './brand/completeness';
export {
  buildAgentContext,
  buildBrandBlock,
  canGenerate,
  generationMissing,
} from './brand/context';
