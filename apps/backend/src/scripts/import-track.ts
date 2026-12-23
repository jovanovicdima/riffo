import { readFile } from 'node:fs/promises';

import { importTrack } from '../services/tracks.ts';
import { disconnectDatabase } from '../prisma/client.js';

const [filePath, title, artist] = process.argv.slice(2);

try {
  if (!filePath || title === undefined) {
    throw new Error('Usage: import:track -- <file.wav> "<title>" ["<artist>"]');
  }

  const wavBytes = await readFile(filePath);
  const { trackId, fingerprintCount } = await importTrack({
    wavBytes,
    title,
    artist,
  });

  console.log(
    `Imported track ${trackId} with ${fingerprintCount} fingerprints.`,
  );
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Import failed: ${message}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
