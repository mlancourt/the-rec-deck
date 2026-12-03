// Table sounds, synthesized (K12). Silent unless the shell's sound setting is on.

export type Sfx = 'draw' | 'place' | 'home' | 'win';

const NOTES: Record<Sfx, [number, number][]> = {
  draw: [[262, 0.03]],
  place: [[175, 0.045]],
  home: [[523, 0.04], [784, 0.07]],
  win: [[523, 0.07], [659, 0.07], [784, 0.07], [1047, 0.18]],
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
