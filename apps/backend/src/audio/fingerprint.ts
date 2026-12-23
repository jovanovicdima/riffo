import type { AudioSignal } from './prepare-audio.js';
import { createSpectrogram, findSpectralPeaks } from './spectrogram.js';

const MIN_FRAME_DISTANCE = 3;
const MAX_FRAME_DISTANCE = 32;
const MAX_TARGETS_PER_ANCHOR = 5;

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

      fingerprints.push({
        key: [anchor.bin, target.bin, frameDistance].join(':'),
        anchorFrame: anchor.frame,
      });

      targetCount++;
    }
  }

  return fingerprints;
}
