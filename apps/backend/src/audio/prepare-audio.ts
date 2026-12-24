import wavefile from 'wavefile';
import { z } from 'zod';

const WAVE_FORMAT_PCM = 0x0001;
const PCM_BITS_PER_SAMPLE = 16;
const MONO_CHANNEL_COUNT = 1;
const STEREO_CHANNEL_COUNT = 2;
const PCM_AMPLITUDE_SCALE = 2 ** (PCM_BITS_PER_SAMPLE - 1);

export const TARGET_SAMPLE_RATE = 16_000;
const FLOAT_WAV_BIT_DEPTH = '32f';
const BITS_PER_BYTE = 8;

const wavFormatSchema = z.object({
  audioFormat: z.literal(WAVE_FORMAT_PCM, {
    error: 'Expected uncompressed PCM audio.',
  }),
  bitsPerSample: z.literal(PCM_BITS_PER_SAMPLE, {
    error: `Expected ${PCM_BITS_PER_SAMPLE}-bit PCM samples.`,
  }),
  numChannels: z.union(
    [z.literal(MONO_CHANNEL_COUNT), z.literal(STEREO_CHANNEL_COUNT)],
    { error: 'Expected mono or stereo audio.' },
  ),
  sampleRate: z.number().int().positive({
    error: 'Expected a positive integer sample rate.',
  }),
});

const wavDataSchema = z.object({
  chunkSize: z.number().int().positive({
    error: 'The WAV file must contain audio data.',
  }),
  samples: z.instanceof(Uint8Array, {
    error: 'Expected binary WAV audio data.',
  }),
});

export type AudioSignal = {
  samples: Float32Array;
  sampleRate: number;
};

function decodeWav(bytes: Uint8Array): AudioSignal {
  const wav = new wavefile.WaveFile(bytes);
  const { numChannels, sampleRate } = wavFormatSchema.parse(wav.fmt);

  const { chunkSize, samples: sampleBytes } = wavDataSchema.parse(wav.data);
  const bytesPerFrame = numChannels * (PCM_BITS_PER_SAMPLE / BITS_PER_BYTE);

  if (
    sampleBytes.byteLength !== chunkSize ||
    sampleBytes.byteLength % bytesPerFrame !== 0
  ) {
    throw new Error('The WAV file contains incomplete audio data.');
  }

  const pcm = wav.getSamples(true);

  if (pcm.length === 0 || pcm.length % numChannels !== 0) {
    throw new Error('The WAV file must contain complete audio frames.');
  }

  const samples = new Float32Array(pcm.length / numChannels);

  for (let frame = 0; frame < samples.length; frame++) {
    const offset = frame * numChannels;
    const firstChannelSample = pcm[offset];

    const amplitude =
      numChannels === MONO_CHANNEL_COUNT
        ? firstChannelSample
        : (firstChannelSample + pcm[offset + 1]) / numChannels;

    samples[frame] = amplitude / PCM_AMPLITUDE_SCALE;
  }

  return { samples, sampleRate };
}

export function prepareAudio(bytes: Uint8Array): AudioSignal {
  const audio = decodeWav(bytes);

  if (audio.sampleRate === TARGET_SAMPLE_RATE) {
    return audio;
  }

  const wav = new wavefile.WaveFile();

  wav.fromScratch(
    MONO_CHANNEL_COUNT,
    audio.sampleRate,
    FLOAT_WAV_BIT_DEPTH,
    audio.samples,
  );

  wav.toSampleRate(TARGET_SAMPLE_RATE, { method: 'cubic', LPF: true });

  const samples = Float32Array.from(wav.getSamples(true));

  if (samples.length === 0) {
    throw new Error('The audio clip is too short to resample.');
  }

  return { samples, sampleRate: TARGET_SAMPLE_RATE };
}

export function decodeMonoPcm16(bytes: Uint8Array): Float32Array {
  const bytesPerSample = PCM_BITS_PER_SAMPLE / BITS_PER_BYTE;
  if (bytes.byteLength === 0 || bytes.byteLength % bytesPerSample !== 0) {
    throw new Error('Expected complete 16-bit PCM samples.');
  }

  const input = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Float32Array(bytes.byteLength / bytesPerSample);
  for (let index = 0; index < samples.length; index++) {
    samples[index] =
      input.getInt16(index * bytesPerSample, true) / PCM_AMPLITUDE_SCALE;
  }
  return samples;
}
