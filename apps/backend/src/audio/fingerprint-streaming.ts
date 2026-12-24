import {
  createPeakPairFingerprint,
  MAX_FRAME_DISTANCE,
  MAX_TARGETS_PER_ANCHOR,
  MIN_FRAME_DISTANCE,
  type AudioFingerprint,
} from './fingerprint.ts';
import {
  createSpectrumCalculator,
  FFT_SIZE,
  findSpectralPeakBins,
  HOP_SIZE,
  TIME_RADIUS,
  type SpectralPeak,
} from './spectrogram.ts';

type PendingAnchor = SpectralPeak & { targets: number };

const PEAK_WINDOW_SIZE = TIME_RADIUS * 2 + 1;

export function createStreamingFingerprinter() {
  const calculateSpectrum = createSpectrumCalculator();
  const sampleWindow = new Float32Array(FFT_SIZE);
  const recentSpectra: Float32Array[] = [];
  let pendingAnchors: PendingAnchor[] = [];
  let samplesInWindow = 0;
  let nextFrame = 0;

  function pushSamples(samples: Float32Array): AudioFingerprint[] {
    const fingerprints: AudioFingerprint[] = [];
    let consumed = 0;

    while (consumed < samples.length) {
      const count = Math.min(
        FFT_SIZE - samplesInWindow,
        samples.length - consumed,
      );
      sampleWindow.set(
        samples.subarray(consumed, consumed + count),
        samplesInWindow,
      );
      samplesInWindow += count;
      consumed += count;

      if (samplesInWindow < FFT_SIZE) break;

      recentSpectra.push(calculateSpectrum(sampleWindow, 0));
      nextFrame++;
      if (recentSpectra.length === PEAK_WINDOW_SIZE) {
        const frame = nextFrame - 1 - TIME_RADIUS;
        pendingAnchors = pendingAnchors.filter(
          (anchor) =>
            frame - anchor.frame <= MAX_FRAME_DISTANCE &&
            anchor.targets < MAX_TARGETS_PER_ANCHOR,
        );

        for (const bin of findSpectralPeakBins(recentSpectra, TIME_RADIUS)) {
          const target = { frame, bin };

          for (const anchor of pendingAnchors) {
            if (
              frame - anchor.frame >= MIN_FRAME_DISTANCE &&
              anchor.targets < MAX_TARGETS_PER_ANCHOR
            ) {
              fingerprints.push(createPeakPairFingerprint(anchor, target));
              anchor.targets++;
            }
          }

          pendingAnchors.push({ ...target, targets: 0 });
        }

        recentSpectra.shift();
      }

      sampleWindow.copyWithin(0, HOP_SIZE);
      samplesInWindow = FFT_SIZE - HOP_SIZE;
    }

    return fingerprints;
  }

  return { pushSamples };
}
