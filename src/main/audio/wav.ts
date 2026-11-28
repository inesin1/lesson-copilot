export function pcm16ToWav(pcm: Buffer, sampleRate = 16000): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2; // mono * 16-bit (2 bytes)

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);  // PCM
  header.writeUInt16LE(1, 22);  // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);  // Block align
  header.writeUInt16LE(16, 34); // Bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

function calcRms(pcm: Buffer): number {
  const samples = Math.floor(pcm.length / 2);
  if (samples === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples; i++) {
    const val = pcm.readInt16LE(i * 2) / 32768;
    sum += val * val;
  }
  return Math.sqrt(sum / samples);
}

export interface VadOptions {
  sampleRate: number;
  rmsThreshold: number;
  endSilenceMs: number;
  minSpeechMs: number;
  maxSpeechMs: number;
}

const DEFAULT_VAD_OPTIONS: VadOptions = {
  sampleRate: 16000,
  rmsThreshold: 0.015,
  endSilenceMs: 1300,
  minSpeechMs: 250,
  maxSpeechMs: 14000,
};

/**
 * Collects PCM16 speech and emits a WAV segment after a pause.
 */
export class VadSegmenter {
  private chunks: Buffer[] = [];
  private preRoll: Buffer[] = [];
  private speaking = false;
  private silenceMs = 0;
  private speechMs = 0;
  private durationMs = 0;
  private opts: VadOptions;

  constructor(
    private onSegment: (wav: Buffer) => void,
    opts?: Partial<VadOptions>,
  ) {
    this.opts = { ...DEFAULT_VAD_OPTIONS, ...opts };
  }

  push(pcm: Buffer): void {
    if (!pcm.length || pcm.length % 2 !== 0) return;
    const durationMs = (pcm.length / 2 / this.opts.sampleRate) * 1000;
    const isVoice = calcRms(pcm) > this.opts.rmsThreshold;

    if (isVoice) {
      if (!this.speaking) {
        this.speaking = true;
        this.chunks = [...this.preRoll];
        this.preRoll = [];
        this.speechMs = 0;
      }
      this.chunks.push(pcm);
      this.speechMs += durationMs;
      this.durationMs += durationMs;
      this.silenceMs = 0;

      if (this.durationMs >= this.opts.maxSpeechMs) {
        this.flush();
      }
    } else if (this.speaking) {
      this.chunks.push(pcm);
      this.silenceMs += durationMs;
      this.durationMs += durationMs;
      if (this.silenceMs >= this.opts.endSilenceMs || this.durationMs >= this.opts.maxSpeechMs) {
        this.flush();
      }
    } else {
      // Keep a short pre-roll to preserve the first syllable.
      this.preRoll.push(pcm);
      if (this.preRoll.length > 3) {
        this.preRoll.shift();
      }
    }
  }

  flush(): void {
    if (this.speaking && this.speechMs >= this.opts.minSpeechMs) {
      const wav = pcm16ToWav(Buffer.concat(this.chunks), this.opts.sampleRate);
      this.reset();
      this.onSegment(wav);
      return;
    }
    this.reset();
  }

  reset(): void {
    this.preRoll = [];
    this.chunks = [];
    this.speaking = false;
    this.silenceMs = 0;
    this.speechMs = 0;
    this.durationMs = 0;
  }
}
