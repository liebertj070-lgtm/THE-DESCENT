/**
 * Lightweight zero-re-render bridge that lets DiveScene project live 3D species
 * anchor positions directly onto their DOM reticle markers each animation frame.
 */
const registeredReticles = new Map<string, HTMLElement>();

export function registerReticleElement(creatureId: string, el: HTMLElement | null): void {
  if (el) {
    registeredReticles.set(creatureId, el);
  } else {
    registeredReticles.delete(creatureId);
  }
}

export function getRegisteredReticles(): ReadonlyMap<string, HTMLElement> {
  return registeredReticles;
}
