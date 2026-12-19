export const DEFAULT_FLUX_MODEL = 'fal-ai/flux/schnell';

export function resolveFluxModel(configured?: string | null): string {
  const requested = (configured || process.env.FLUX_MODEL || DEFAULT_FLUX_MODEL).trim();
  // Old Together / retired ids: keep stale env working via fal schnell.
  if (
    !requested ||
    /juggernaut|qwen-image|flux\.1-schnell-free|black-forest-labs\//i.test(requested)
  ) {
    if (requested && requested !== DEFAULT_FLUX_MODEL) {
      console.warn(`[ai] Flux model "${requested}" is unavailable; using "${DEFAULT_FLUX_MODEL}" on fal.ai.`);
    }
    return DEFAULT_FLUX_MODEL;
  }
  return requested;
}
