// The month wheel's click, made here rather than loaded: a tick of noise over a short, high knock,
// gone in a fiftieth of a second.
let ctx: AudioContext | undefined, sound: AudioBuffer | undefined, last = 0;

export function prepare() {
  if (ctx) return;
  try {
    // Under an iPhone's silent switch, and alongside whatever music is playing.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'ambient';
    ctx = new AudioContext({ latencyHint: 'interactive' });
    sound = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.02), ctx.sampleRate);
    const wave = sound.getChannelData(0);
    for (let i = 0; i < wave.length; i++) {
      const t = i / ctx.sampleRate;
      wave[i] = 0.12 * (Math.random() * 2 - 1) * Math.exp(-t / 0.0008) + 0.2 * Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t / 0.003);
    }
  } catch { /* no sound here */ }
}

/** Browsers keep a page silent until its visitor has pressed something, and on an iPhone only a tap
 *  counts, not a drag: a wheel turned there before anything was tapped is quiet. True once it can be heard. */
export function ready(): boolean {
  prepare();
  if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
  return ctx?.state === 'running';
}

export function click() {
  // Months flung by faster than this would buzz.
  if (ctx?.state !== 'running' || ctx.currentTime - last < 0.03) return;
  last = ctx.currentTime;
  const s = ctx.createBufferSource();
  s.buffer = sound!;
  s.connect(ctx.destination);
  s.start();
}
