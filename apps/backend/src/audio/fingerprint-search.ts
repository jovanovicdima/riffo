import type { AudioFingerprint } from './fingerprint.js';

type FingerprintedTrack = {
  trackId: string;
  fingerprints: readonly AudioFingerprint[];
};

type FingerprintOccurrence = {
  trackId: string;
  anchorFrame: number;
};

type FingerprintIndex = Map<string, FingerprintOccurrence[]>;

type TrackMatch = {
  trackId: string;
  offsetFrame: number;
  score: number;
};

export function buildFingerprintIndex(
  tracks: readonly FingerprintedTrack[],
): FingerprintIndex {
  const index: FingerprintIndex = new Map();

  for (const { trackId, fingerprints } of tracks) {
    for (const { key, anchorFrame } of fingerprints) {
      const occurrences = index.get(key) ?? [];
      occurrences.push({ trackId, anchorFrame });
      index.set(key, occurrences);
    }
  }

  return index;
}

export function rankFingerprintMatches(
  index: FingerprintIndex,
  query: readonly AudioFingerprint[],
): TrackMatch[] {
  const votesByTrack = new Map<string, Map<number, number>>();

  for (const fingerprint of query) {
    const occurrences = index.get(fingerprint.key) ?? [];

    for (const { trackId, anchorFrame } of occurrences) {
      const offsetFrame = anchorFrame - fingerprint.anchorFrame;
      const votesByOffset =
        votesByTrack.get(trackId) ?? new Map<number, number>();
      const score = (votesByOffset.get(offsetFrame) ?? 0) + 1;

      votesByOffset.set(offsetFrame, score);
      votesByTrack.set(trackId, votesByOffset);
    }
  }

  const matches: TrackMatch[] = [];

  for (const [trackId, votesByOffset] of votesByTrack) {
    let bestMatch: TrackMatch | undefined;

    for (const [offsetFrame, score] of votesByOffset) {
      if (!bestMatch || score > bestMatch.score) {
        bestMatch = { trackId, offsetFrame, score };
      }
    }

    if (bestMatch) {
      matches.push(bestMatch);
    }
  }

  return matches.sort((first, second) => second.score - first.score);
}
