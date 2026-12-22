/* VIER BRÜDER: hands the microphone to voice.js in small low-rate packets, for the relay fallback only. */
class Tap extends AudioWorkletProcessor {
  constructor(o) {
    super(); const p = o.processorOptions;
    this.step = sampleRate / p.rate; this.out = new Float32Array(p.frame); this.n = 0; this.pos = 0; this.last = 0;
  }
  process(inputs) {
    const x = inputs[0] && inputs[0][0]; if (!x) return true;
    // linear resampling; pos is where the next output sample falls, measured from this block's first sample
    while (this.pos < x.length) {
      const i = Math.floor(this.pos), f = this.pos - i, a = i === 0 ? this.last : x[i - 1], b = x[i];
      this.out[this.n++] = a + (b - a) * f;
      if (this.n === this.out.length) { this.port.postMessage(this.out.slice()); this.n = 0; }
      this.pos += this.step;
    }
    this.pos -= x.length; this.last = x[x.length - 1];
    return true;
  }
}
registerProcessor('vb-tap', Tap);
