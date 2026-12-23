import { createFingerprints } from '../audio/fingerprint.js';
import { prepareAudio } from '../audio/prepare-audio.js';
import { prisma } from '../prisma/client.js';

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
