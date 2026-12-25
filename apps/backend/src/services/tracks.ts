import { createFingerprints } from '../audio/fingerprint.ts';
import {
  buildFingerprintIndex,
  rankFingerprintMatches,
  type TrackMatch,
} from '../audio/fingerprint-search.ts';
import {
  prepareAudio,
  TARGET_SAMPLE_RATE,
  type AudioSignal,
} from '../audio/prepare-audio.ts';
import { HOP_SIZE } from '../audio/spectrogram.ts';
import { prisma } from '../prisma/client.ts';

const MIN_MATCH_SCORE = 400;

type ImportTrackInput = {
  wavBytes: Uint8Array;
  title: string;
  artist?: string;
};

export async function importTrack({
  wavBytes,
  title,
  artist,
}: ImportTrackInput) {
  const trackTitle = title.trim();

  if (!trackTitle) {
    throw new Error('The track title is required.');
  }

  const audio = prepareAudio(wavBytes);
  const fingerprints = createFingerprints(audio);

  if (fingerprints.length === 0) {
    throw new Error('No fingerprints could be extracted from this WAV file.');
  }

  const track = await prisma.track.create({
    data: {
      title: trackTitle,
      artist: artist?.trim() || null,
      fingerprints: {
        createMany: { data: fingerprints },
      },
    },
    select: { id: true },
  });

  return { trackId: track.id, fingerprintCount: fingerprints.length };
}

export async function loadTrackCatalog() {
  const tracks = await prisma.track.findMany({
    select: {
      id: true,
      title: true,
      artist: true,
      fingerprints: { select: { key: true, anchorFrame: true } },
    },
  });

  const index = buildFingerprintIndex(
    tracks.map(({ id, fingerprints }) => ({ trackId: id, fingerprints })),
  );
  const tracksById = new Map(
    tracks.map(({ id, title, artist }) => [id, { id, title, artist }]),
  );

  return { index, tracksById };
}

export type TrackCatalog = Awaited<ReturnType<typeof loadTrackCatalog>>;

export function recognizeTrack(wavBytes: Uint8Array, catalog: TrackCatalog) {
  let audio: AudioSignal;

  try {
    audio = prepareAudio(wavBytes);
  } catch {
    return { kind: 'invalid-wav' } as const;
  }

  const query = createFingerprints(audio);
  const matches = rankFingerprintMatches(catalog.index, query);
  return {
    kind: 'result',
    match: selectRecognizedTrack(catalog, matches),
  } as const;
}

export function selectRecognizedTrack(
  catalog: TrackCatalog,
  [best, second]: readonly TrackMatch[],
) {
  if (!best || best.score < MIN_MATCH_SCORE || best.score === second?.score) {
    return null;
  }

  const track = catalog.tracksById.get(best.trackId);
  if (!track) {
    throw new Error('Matched track is missing from the catalog.');
  }

  return {
    ...track,
    offsetFrame: best.offsetFrame,
    offsetSeconds: (best.offsetFrame * HOP_SIZE) / TARGET_SAMPLE_RATE,
    score: best.score,
  };
}
