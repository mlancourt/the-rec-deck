// Sortie sounds (X26), synthesized. Silent unless the shell's sound setting is on. The guns make no sound.

export type Sfx = 'hit' | 'boom' | 'bigBoom' | 'pickup' | 'odds' | 'trick' | 'warn' | 'win' | 'loss';

/** Each cue: [frequency, seconds] notes, played one after another. */
const NOTES: Record<Sfx, [number, number][]> = {
  hit: [[110, 0.06], [73, 0.12]],
  boom: [[98, 0.05], [62, 0.08]],
  bigBoom: [[82, 0.08], [55, 0.12], [41, 0.2]],
  pickup: [[784, 0.04], [1175, 0.08]],
  odds: [[659, 0.05], [880, 0.05], [1319, 0.1]],
  trick: [[1568, 0.05], [784, 0.06], [392, 0.08], [196, 0.16]],
  warn: [[311, 0.12], [233, 0.12], [311, 0.12], [233, 0.12]],
  win: [[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.2]],
  loss: [[294, 0.12], [220, 0.12], [147, 0.3]],
};

export interface SfxPlayer {
  play(kind: Sfx): void;
  close(): void;
}

export function makeSfx(on: boolean): SfxPlayer {
  let ac: AudioContext | null = null;
  return {
    play(kind) {
      if (!on) return;
      try {
        ac ??= new AudioContext();
        let t = ac.currentTime;
        for (const [freq, dur] of NOTES[kind]) {
          const osc = ac.createOscillator();
          const gain = ac.createGain();
          osc.type = 'square';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.05, t);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(gain).connect(ac.destination);
          osc.start(t);
          osc.stop(t + dur);
          t += dur;
        }
      } catch {
        /* no audio: fine */
      }
    },
    close() {
      void ac?.close().catch(() => undefined);
      ac = null;
    },
  };
}
