/* Jingle Bells — a tiny WebAudio synth so the page has no audio files. */

const NOTE = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0, B5: 987.77, C6: 1046.5 };

// [note, beats]
const MELODY = [
  ['E4', .5], ['E4', .5], ['E4', 1],
  ['E4', .5], ['E4', .5], ['E4', 1],
  ['E4', .5], ['G4', .5], ['C4', .75], ['D4', .25], ['E4', 1.5],
  ['F4', .5], ['F4', .5], ['F4', .5], ['F4', .5],
  ['F4', .5], ['E4', .5], ['E4', .5], ['E4', .25], ['E4', .25],
  ['E4', .5], ['D4', .5], ['D4', .5], ['E4', .5], ['D4', 1], ['G4', 1],
  ['E4', .5], ['E4', .5], ['E4', 1],
  ['E4', .5], ['E4', .5], ['E4', 1],
  ['E4', .5], ['G4', .5], ['C4', .75], ['D4', .25], ['E4', 1.5],
  ['F4', .5], ['F4', .5], ['F4', .5], ['F4', .5],
  ['F4', .5], ['E4', .5], ['E4', .5], ['E4', .25], ['E4', .25],
  ['G4', .5], ['G4', .5], ['F4', .5], ['D4', .5], ['C4', 1.5],
];

export class Music {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.timer = null;
    this.playing = false;
    this.tempo = 0.26; // seconds per beat
  }

  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
  }

  bell(freq, time, dur, gain = 0.16) {
    const c = this.ctx;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(gain, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur * 1.6);

    const o1 = c.createOscillator();
    o1.type = 'triangle';
    o1.frequency.value = freq;

    const o2 = c.createOscillator();
    o2.type = 'sine';
    o2.frequency.value = freq * 2.01;

    const g2 = c.createGain();
    g2.gain.value = 0.35;

    o1.connect(g);
    o2.connect(g2).connect(g);
    g.connect(this.master);

    o1.start(time); o2.start(time);
    o1.stop(time + dur * 1.7); o2.stop(time + dur * 1.7);
  }

  schedule() {
    if (!this.playing) return;
    const c = this.ctx;
    let t = c.currentTime + 0.08;
    const beat = this.tempo;
    const total = MELODY.reduce((a, n) => a + n[1], 0);
    for (const [name, len] of MELODY) {
      const f = NOTE[name];
      const dur = len * beat;
      if (f) this.bell(f, t, Math.max(0.09, dur * 0.9), 0.15);
      // gentle bass on the downbeat
      if (Math.round(t / beat) % 4 === 0) this.bell(f ? f * 0.5 : 130, t, dur * 1.4, 0.07);
      t += dur;
    }
    const loopMs = total * beat * 1000;
    this.timer = setTimeout(() => this.schedule(), loopMs - 60);
  }

  start() {
    this.ensure();
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.playing = true;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.4);
    this.schedule();
  }

  stop() {
    this.playing = false;
    clearTimeout(this.timer);
    if (this.master) this.master.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.2);
  }

  toggle() {
    this.playing ? this.stop() : this.start();
    return this.playing;
  }
}
