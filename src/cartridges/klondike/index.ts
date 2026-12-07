// KLONDIKE — draw one, unlimited passes, and every deal can be won (the list is proven by the solver at build time).
// Cards, table and motion are ours; colours come from the theme.

import type { CartridgeContext, CartridgeManifest } from '../../shell/contract';
import { start } from './play';

export const manifest: CartridgeManifest = {
  id: 'klondike',
  title: 'SOLITAIRE',
  tagline: 'Every deal can be won.',
  icon: '♠',
  kind: 'session',
  scoring: 'score',
  version: '1.3.0',
};

export function mount(el: HTMLElement, ctx: CartridgeContext): () => void {
  return start(el, ctx, manifest.id);
}
