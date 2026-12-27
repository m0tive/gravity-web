/** Turns voice recipes into Web Audio nodes. Works on a live or an offline context. */
import type { Layer, Voice } from './voices.ts';
import { voiceDuration } from './voices.ts';

/** Random values per second in the noise buffer at playback rate 1. */
const NOISE_RATE = 8000;
const NOISE_SECONDS = 2;

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Sample-and-hold noise: the steps are what make it sound 8-bit. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (buffer) return buffer;
  const length = Math.round(ctx.sampleRate * NOISE_SECONDS);
  buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const hold = ctx.sampleRate / NOISE_RATE;
  let seed = 0x2f6e2b1;
  let value = 0;
  let next = 0;
  let sum = 0;
  for (let i = 0; i < length; i++) {
    if (i >= next) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      value = (seed >>> 0) / 0x80000000 - 1;
      next += hold;
    }
    data[i] = value;
    sum += value;
  }
  // A loop with a mean other than zero would be a constant offset.
  const mean = sum / length;
  for (let i = 0; i < length; i++) data[i]! -= mean;
  noiseBuffers.set(ctx, buffer);
  return buffer;
}

export interface Master {
  /** Connect voices here. */
  input: AudioNode;
  setMuted(muted: boolean): void;
}

/** Highest level that can ever reach the speaker. */
const CEILING = 0.95;

function clipCurve(): Float32Array<ArrayBuffer> {
  const knee = 0.7;
  const curve = new Float32Array(1025);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (CEILING - knee) * Math.tanh((a - knee) / (CEILING - knee));
    curve[i] = Math.sign(x) * y;
  }
  return curve;
}

export function createMaster(ctx: BaseAudioContext, muted = false): Master {
  const input = ctx.createGain();
  // Removes any offset, then the gentle top cut of an old machine's output filter.
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 25;
  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 7000;
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -12;
  compressor.knee.value = 6;
  compressor.ratio.value = 12;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.15;
  // Sets the overall loudness, after the compressor and its own make-up gain.
  const trim = ctx.createGain();
  trim.gain.value = 1.2;
  // Catches what gets past the compressor's attack.
  const clip = ctx.createWaveShaper();
  clip.curve = clipCurve();
  const mute = ctx.createGain();
  mute.gain.value = muted ? 0 : 1;

  input
    .connect(highpass)
    .connect(lowpass)
    .connect(compressor)
    .connect(trim)
    .connect(clip)
    .connect(mute)
    .connect(ctx.destination);

  return {
    input,
    setMuted(m) {
      mute.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.01);
    },
  };
}

/** A panner where the browser has one; `output` is what to connect onwards. */
function panned(ctx: BaseAudioContext, pan: number, dest: AudioNode) {
  if (typeof ctx.createStereoPanner !== 'function') return { input: dest, node: null };
  const node = ctx.createStereoPanner();
  node.pan.value = pan;
  node.connect(dest);
  return { input: node as AudioNode, node };
}

function playLayer(
  ctx: BaseAudioContext,
  layer: Layer,
  dest: AudioNode,
  start: number,
): AudioScheduledSourceNode {
  const t = start + layer.at;
  const end = t + layer.dur;
  const attack = 0.004;

  let source: AudioScheduledSourceNode;
  let pitch: AudioParam;
  let scale = 1;
  if (layer.wave === 'noise') {
    const node = ctx.createBufferSource();
    node.buffer = noiseBuffer(ctx);
    node.loop = true;
    pitch = node.playbackRate;
    scale = 1 / NOISE_RATE;
    source = node;
  } else {
    const node = ctx.createOscillator();
    node.type = layer.wave;
    pitch = node.frequency;
    source = node;
  }
  pitch.setValueAtTime(layer.freq * scale, t);
  if (layer.to !== undefined) pitch.exponentialRampToValueAtTime(layer.to * scale, end);

  let head: AudioNode = source;
  if (layer.filter) {
    const filter = ctx.createBiquadFilter();
    filter.type = layer.filter.type;
    filter.frequency.setValueAtTime(layer.filter.freq, t);
    if (layer.filter.to !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(layer.filter.to, end);
    }
    head = head.connect(filter);
  }

  const env = ctx.createGain();
  env.gain.value = 0;
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(layer.gain, t + attack);
  env.gain.setValueAtTime(layer.gain, t + Math.max(attack, layer.dur * (layer.hold ?? 0)));
  env.gain.exponentialRampToValueAtTime(layer.gain * 0.01, end - 0.004);
  env.gain.linearRampToValueAtTime(0, end);
  head.connect(env).connect(dest);

  source.start(t);
  source.stop(end + 0.01);
  return source;
}

export interface Playing {
  /** Cut it short without a click. */
  stop(): void;
}

export function playVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  voice: Voice,
  when: number = ctx.currentTime,
): Playing {
  const out = ctx.createGain();
  out.gain.value = voice.level ?? 1;
  const pan = panned(ctx, voice.pan, dest);
  out.connect(pan.input);

  let longest = 0;
  let last: AudioScheduledSourceNode | null = null;
  const sources = voice.layers.map((layer) => {
    const source = playLayer(ctx, layer, out, when);
    if (layer.at + layer.dur >= longest) {
      longest = layer.at + layer.dur;
      last = source;
    }
    return source;
  });
  const release = () => {
    out.disconnect();
    pan.node?.disconnect();
  };
  (last as AudioScheduledSourceNode | null)?.addEventListener('ended', release);

  return {
    stop() {
      const now = ctx.currentTime;
      if (now >= when + voiceDuration(voice)) return;
      out.gain.setTargetAtTime(0, now, 0.008);
      for (const source of sources) source.stop(now + 0.05);
    },
  };
}

export interface Engine {
  set(on: boolean, pan?: number, level?: number): void;
  stop(): void;
}

const ENGINE_GAIN = 0.08;

/** One ship's thruster: looped noise that runs all the time and is faded in and out. */
export function createEngine(ctx: BaseAudioContext, dest: AudioNode, player: number): Engine {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  source.loop = true;
  // The two players' engines differ a little, so they can be told apart.
  source.playbackRate.value = player === 0 ? 0.55 : 0.68;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = player === 0 ? 520 : 680;
  filter.Q.value = 3;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  const pan = panned(ctx, 0, dest);
  source.connect(filter).connect(gain).connect(pan.input);
  source.start(0, player * 0.7);

  let on = false;
  let loud = 1;
  return {
    set(next, side, level = 1) {
      if (side !== undefined && pan.node && pan.node.pan.value !== side) pan.node.pan.value = side;
      // Small changes of distance are not worth a new ramp.
      if (next === on && (!on || Math.abs(level - loud) < 0.05)) return;
      on = next;
      loud = level;
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(on ? ENGINE_GAIN * loud : 0, now, on ? 0.012 : 0.035);
    },
    stop() {
      source.stop();
      gain.disconnect();
      pan.node?.disconnect();
    },
  };
}
