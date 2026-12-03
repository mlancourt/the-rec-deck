// EX FORCE — a vertical scrolling shooter set in Craig Alanson's Expeditionary Force. A fan game: his names,
// our own art and words. One thumb flies the ship, it fires on its own, a sortie is one sector.

import type { CartridgeContext, CartridgeManifest } from '../../shell/contract';
import { start } from './view';

export const manifest: CartridgeManifest = {
  id: 'ex-force',
  title: 'EX FORCE',
  tagline: 'The monkeys have a starship.',
  icon: '🚀',
  kind: 'session',
  scoring: 'score',
  version: '1.0.0',
};

export function mount(el: HTMLElement, ctx: CartridgeContext): () => void {
  return start(el, ctx, manifest.id);
}
