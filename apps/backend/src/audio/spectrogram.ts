import FFT from 'fft.js';
import type { AudioSignal } from './prepare-audio.ts';

export const FFT_SIZE = 1_024;
export const HOP_SIZE = 256;
const FREQUENCY_BIN_COUNT = FFT_SIZE / 2 + 1;
const COMPONENTS_PER_BIN = 2;

export const TIME_RADIUS = 2;
const FREQUENCY_RADIUS = 2;
const MIN_RELATIVE_POWER = 0.01;

const hannWindow = Float64Array.from(
  { length: FFT_SIZE },
  (_, index) => 0.5 * (1 - Math.cos((2 * Math.PI * index) / (FFT_SIZE - 1))),
);

export type Spectrogram = {
  frames: Float32Array[];
  sampleRate: number;
  fftSize: number;
  hopSize: number;
};

export type SpectralPeak = {
  frame: number;
  bin: number;
};

export function createSpectrumCalculator() {
  const fft = new FFT(FFT_SIZE);
  const windowedSamples = new Array<number>(FFT_SIZE).fill(0);
  const spectrum = fft.createComplexArray();

  return (samples: Float32Array, offset: number): Float32Array => {
    for (let index = 0; index < FFT_SIZE; index++) {
      windowedSamples[index] = samples[offset + index] * hannWindow[index];
    }

    fft.realTransform(spectrum, windowedSamples);

    const power = new Float32Array(FREQUENCY_BIN_COUNT);
    for (let bin = 0; bin < power.length; bin++) {
      const index = bin * COMPONENTS_PER_BIN;
      const real = spectrum[index];
      const imaginary = spectrum[index + 1];

      power[bin] = real * real + imaginary * imaginary;
    }

    return power;
  };
}

export function createSpectrogram(audio: AudioSignal): Spectrogram {
  const calculateSpectrum = createSpectrumCalculator();
  const frames: Float32Array[] = [];

  for (
    let offset = 0;
    offset + FFT_SIZE <= audio.samples.length;
    offset += HOP_SIZE
  ) {
    frames.push(calculateSpectrum(audio.samples, offset));
  }

  return {
    frames,
    sampleRate: audio.sampleRate,
    fftSize: FFT_SIZE,
    hopSize: HOP_SIZE,
  };
}

function isLocalPeak(
  frames: Spectrogram['frames'],
  frame: number,
  bin: number,
): boolean {
  const power = frames[frame][bin];

  for (
    let nearFrame = frame - TIME_RADIUS;
    nearFrame <= frame + TIME_RADIUS;
    nearFrame++
  ) {
    for (
      let nearBin = bin - FREQUENCY_RADIUS;
      nearBin <= bin + FREQUENCY_RADIUS;
      nearBin++
    ) {
      if (nearFrame === frame && nearBin === bin) {
        continue;
      }

      if (frames[nearFrame][nearBin] >= power) {
        return false;
      }
    }
  }

  return true;
}

export function findSpectralPeakBins(
  frames: Spectrogram['frames'],
  frame: number,
): number[] {
  const spectrum = frames[frame];
  const maxPower = Math.max(...spectrum);
  if (maxPower === 0) return [];

  const minPower = maxPower * MIN_RELATIVE_POWER;
  const bins: number[] = [];
  for (
    let bin = FREQUENCY_RADIUS;
    bin + FREQUENCY_RADIUS < spectrum.length;
    bin++
  ) {
    if (spectrum[bin] >= minPower && isLocalPeak(frames, frame, bin)) {
      bins.push(bin);
    }
  }
  return bins;
}

export function findSpectralPeaks({ frames }: Spectrogram): SpectralPeak[] {
  const peaks: SpectralPeak[] = [];
  for (let frame = TIME_RADIUS; frame + TIME_RADIUS < frames.length; frame++) {
    for (const bin of findSpectralPeakBins(frames, frame)) {
      peaks.push({ frame, bin });
    }
  }
  return peaks;
}
