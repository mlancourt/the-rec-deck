import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

type Handler = (event: Record<string, unknown>) => void;

/** Run the service-worker template with fake globals and return its event handlers. */
function loadSw(cacheKeys: string[]) {
  const src = readFileSync(join(import.meta.dirname, 'sw-template.js'), 'utf8')
    .replace('__VERSION__', 'newversion00')
    .replace('__PRECACHE__', '["/", "/index.html"]');
  const handlers: Record<string, Handler> = {};
  const self = {
    location: { origin: 'https://deck.example.test' },
    addEventListener: (type: string, fn: Handler) => (handlers[type] = fn),
    clients: { claim: () => Promise.resolve() },
    skipWaiting: () => Promise.resolve(),
  };
  const caches = {
    keys: async () => cacheKeys,
    delete: vi.fn(async () => true),
    match: vi.fn(async () => undefined),
    open: vi.fn(async () => ({ put: async () => {}, addAll: async () => {} })),
  };
  const fetch = vi.fn(async () => new Response('{}'));
  new Function('self', 'caches', 'fetch', src)(self, caches, fetch);
  return { handlers, caches, fetch };
}

describe('service worker', () => {
  it('leaves /api/ requests to the network, on any origin', () => {
    const { handlers, caches, fetch } = loadSw([]);
    for (const url of ['https://api.example.test/api/stats', 'https://deck.example.test/api/stats']) {
      const respondWith = vi.fn();
      handlers.fetch({ request: { method: 'GET', url, mode: 'cors' }, respondWith });
      expect(respondWith).not.toHaveBeenCalled();
    }
    expect(caches.open).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('on activate deletes the old API cache and old shells, keeping the current shell', async () => {
    const { handlers, caches } = loadSw(['recdeck-api', 'recdeck-shell-oldversion00', 'recdeck-shell-newversion00']);
    let done: Promise<unknown> = Promise.resolve();
    handlers.activate({ waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    expect(caches.delete.mock.calls.map((c: unknown[]) => c[0]).sort()).toEqual(['recdeck-api', 'recdeck-shell-oldversion00']);
  });
});
