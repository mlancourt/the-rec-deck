import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as registry from './_registry';
import type { Cartridge } from '../shell/contract';

const entries = Object.entries(registry) as [string, Cartridge][];
const dir = join(import.meta.dirname, '.');
const folders = readdirSync(dir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_'))
  .map((d) => d.name);

// Things a cartridge must never reach for: network, storage, the URL, or DOM outside its `el`.
const FORBIDDEN = [
  /\bfetch\s*\(/,
  /XMLHttpRequest/,
  /WebSocket/,
  /sendBeacon/,
  /localStorage/,
  /sessionStorage/,
  /indexedDB/,
  /document\.cookie/,
  /\blocation\b/,
  /\bhistory\./,
  /document\.(body|head|documentElement|querySelector|querySelectorAll|getElementById|getElementsBy)/,
  /\bwindow\.(open|top|parent)\b/,
  /\bimport\s*\(/, // dynamic import: a way to load code from anywhere
  /\bcaches\./,
  /ownerDocument/,
  /url\(\s*['"]?https?:/i, // an external font or image inside injected CSS
];

// The one sanctioned Web Worker: the chess engine, loaded same-origin.
const WORKER_ALLOWED = new Set(['chess/engine.ts']);
const shellDir = resolve(dir, '..', 'shell');

/** Everything wrong with one cartridge source file. `rel` is its path under src/cartridges/. */
function violations(rel: string, text: string): string[] {
  const src = text.replace(/\/\/.*$/gm, '');
  const out = FORBIDDEN.filter((re) => re.test(src)).map(String);
  if (/\bnew\s+Worker\s*\(/.test(src) && !WORKER_ALLOWED.has(rel)) out.push('new Worker(');
  // From the shell a cartridge may import types from contract, and nothing else.
  const from = /\b(import|export)\s+(type\s+)?[^;'"]*?from\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]/g;
  for (const m of src.matchAll(from)) {
    const spec = m[3] ?? m[4] ?? '';
    const target = resolve(dir, dirname(rel), spec);
    if (!spec.startsWith('.') || relative(shellDir, target).startsWith('..')) continue;
    if (!(m[1] === 'import' && m[2] && target === join(shellDir, 'contract'))) out.push(`shell import: ${m[0]}`);
  }
  return out;
}

function sources(folder: string): string[] {
  const out: string[] = [];
  const walk = (p: string) => {
    for (const d of readdirSync(p, { withFileTypes: true })) {
      const full = join(p, d.name);
      if (d.isDirectory()) walk(full);
      else if (/\.ts$/.test(d.name) && !/\.test\.ts$/.test(d.name)) out.push(full);
    }
  };
  walk(join(dir, folder));
  return out;
}

describe('cartridge registry', () => {
  it('has at least one cartridge', () => {
    expect(entries.length).toBeGreaterThan(0);
  });

  it('registers every cartridge folder exactly once', () => {
    const ids = entries.map(([, c]) => c.manifest.id).sort();
    expect(ids).toEqual([...folders].sort());
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe.each(entries)('cartridge %s', (_name, cart) => {
  const m = cart.manifest;

  it('exports a well-formed manifest', () => {
    expect(Object.keys(m).sort()).toEqual(['icon', 'id', 'kind', 'scoring', 'tagline', 'title', 'version']);
    expect(m.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(m.title).toBeTypeOf('string');
    expect(m.title.length).toBeGreaterThan(0);
    expect(m.tagline).toBeTypeOf('string');
    expect(m.icon).toBeTypeOf('string');
    expect(m.icon.length).toBeGreaterThan(0);
    expect(['session', 'daily', 'endless']).toContain(m.kind);
    expect(['winloss', 'score', 'time', 'moves']).toContain(m.scoring);
    expect(m.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('exports mount(el, ctx)', () => {
    expect(cart.mount).toBeTypeOf('function');
    expect(cart.mount.length).toBe(2);
  });

  it('exports nothing beyond manifest and mount', () => {
    expect(Object.keys(cart).sort()).toEqual(['manifest', 'mount']);
  });

  it('never touches network, storage, the URL, or DOM outside its element', () => {
    for (const file of sources(m.id)) {
      const rel = relative(dir, file).split('\\').join('/');
      expect(violations(rel, readFileSync(file, 'utf8')), file).toEqual([]);
    }
  });
});

describe('the source scan', () => {
  const bad = (src: string, rel = 'demo/index.ts') => violations(rel, src);

  it('allows type imports from contract and nothing else from the shell', () => {
    expect(bad(`import type { CartridgeContext } from '../../shell/contract';`)).toEqual([]);
    expect(bad(`import { prefs } from '../../shell/prefs';`)).toHaveLength(1);
    expect(bad(`import type { Snapshot } from '../../shell/deck';`)).toHaveLength(1);
    expect(bad(`import { centralToday } from '../../shell/contract';`)).toHaveLength(1);
    expect(bad(`export { submitResult } from '../../shell/deck';`)).toHaveLength(1);
    expect(bad(`import '../../shell/sound';`)).toHaveLength(1);
    expect(bad(`import { a } from './rules';`)).toEqual([]);
  });

  it('allows new Worker( only in chess/engine.ts', () => {
    expect(bad(`const w = new Worker(url);`)).toEqual(['new Worker(']);
    expect(bad(`const w = new Worker(url);`, 'chess/engine.ts')).toEqual([]);
  });

  it('flags dynamic import, caches, ownerDocument and external CSS urls', () => {
    expect(bad(`const m = await import('https://cdn.example.test/x.js');`)).toHaveLength(1);
    expect(bad(`await caches.open('x');`)).toHaveLength(1);
    expect(bad(`el.ownerDocument.body.append(x);`)).toHaveLength(1);
    expect(bad("const CSS = `.a{background:url(https://img.example.test/a.png)}`;")).toHaveLength(1);
    expect(bad("const CSS = `.a{background:url('http://img.example.test/a.png')}`;")).toHaveLength(1);
    expect(bad("const CSS = `.a{background:url(data:image/png;base64,AAAA)}`;")).toEqual([]);
  });
});
