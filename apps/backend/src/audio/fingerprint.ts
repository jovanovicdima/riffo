import type { AudioSignal } from './prepare-audio.ts';
import {
  createSpectrogram,
  findSpectralPeaks,
  type SpectralPeak,
} from './spectrogram.ts';

export const MIN_FRAME_DISTANCE = 3;
export const MAX_FRAME_DISTANCE = 32;
export const MAX_TARGETS_PER_ANCHOR = 5;

export type AudioFingerprint = {
  key: string;
  anchorFrame: number;
};

export function createFingerprints(audio: AudioSignal): AudioFingerprint[] {
  const spectrogram = createSpectrogram(audio);
  const peaks = findSpectralPeaks(spectrogram);
  const fingerprints: AudioFingerprint[] = [];

  for (const [anchorIndex, anchor] of peaks.entries()) {
    let targetCount = 0;

    for (
      let targetIndex = anchorIndex + 1;
      targetIndex < peaks.length && targetCount < MAX_TARGETS_PER_ANCHOR;
      targetIndex++
    ) {
      const target = peaks[targetIndex];
      const frameDistance = target.frame - anchor.frame;

      if (frameDistance > MAX_FRAME_DISTANCE) {
        break;
      }

      if (frameDistance < MIN_FRAME_DISTANCE) {
        continue;
      }

      fingerprints.push(createPeakPairFingerprint(anchor, target));

      targetCount++;
    }
  }

  return fingerprints;
}

export function createPeakPairFingerprint(
  anchor: SpectralPeak,
  target: SpectralPeak,
): AudioFingerprint {
  return {
    key: [anchor.bin, target.bin, target.frame - anchor.frame].join(':'),
    anchorFrame: anchor.frame,
  };
}
