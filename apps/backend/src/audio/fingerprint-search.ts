import type { AudioFingerprint } from './fingerprint.ts';

type FingerprintedTrack = {
  trackId: string;
  fingerprints: readonly AudioFingerprint[];
};

type FingerprintOccurrence = {
  trackId: string;
  anchorFrame: number;
};

type FingerprintIndex = Map<string, FingerprintOccurrence[]>;

export type TrackMatch = {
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

type OffsetVotes = { offsetFrame: number; score: number; order: number };

type TrackVotes = {
  byOffset: Map<number, OffsetVotes>;
  best: OffsetVotes;
};

export function createFingerprintMatcher(index: FingerprintIndex) {
  const votesByTrack = new Map<string, TrackVotes>();

  function addFingerprints(query: readonly AudioFingerprint[]) {
    for (const fingerprint of query) {
      for (const { trackId, anchorFrame } of index.get(fingerprint.key) ?? []) {
        const offsetFrame = anchorFrame - fingerprint.anchorFrame;
        let track = votesByTrack.get(trackId);

        if (!track) {
          const first = { offsetFrame, score: 0, order: 0 };
          track = { byOffset: new Map([[offsetFrame, first]]), best: first };
          votesByTrack.set(trackId, track);
        }

        let votes = track.byOffset.get(offsetFrame);
        if (!votes) {
          votes = { offsetFrame, score: 0, order: track.byOffset.size };
          track.byOffset.set(offsetFrame, votes);
        }

        votes.score++;
        if (
          votes.score > track.best.score ||
          (votes.score === track.best.score && votes.order < track.best.order)
        ) {
          track.best = votes;
        }
      }
    }
  }

  function rank(): TrackMatch[] {
    return Array.from(votesByTrack, ([trackId, { best }]) => ({
      trackId,
      offsetFrame: best.offsetFrame,
      score: best.score,
    })).sort((first, second) => second.score - first.score);
  }

  return { addFingerprints, rank };
}

export function rankFingerprintMatches(
  index: FingerprintIndex,
  query: readonly AudioFingerprint[],
): TrackMatch[] {
  const matcher = createFingerprintMatcher(index);
  matcher.addFingerprints(query);
  return matcher.rank();
}
