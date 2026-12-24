import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { createFingerprintMatcher } from './audio/fingerprint-search.ts';
import { decodeMonoPcm16, TARGET_SAMPLE_RATE } from './audio/prepare-audio.ts';
import { selectRecognizedTrack, type TrackCatalog } from './services/tracks.ts';
import { createStreamingFingerprinter } from './audio/fingerprint-streaming.ts';

const SECONDS_PER_PACKET = 0.5;
const SESSION_SECONDS = 20;
const OFFSET_TOLERANCE_FRAMES = 2;
const MAX_SESSION_PACKETS = SESSION_SECONDS / SECONDS_PER_PACKET;
const PCM_PACKET_BYTES =
  TARGET_SAMPLE_RATE * SECONDS_PER_PACKET * Int16Array.BYTES_PER_ELEMENT;

const WEBSOCKET_CLOSE_CODES = {
  NORMAL_CLOSURE: 1000,
  POLICY_VIOLATION: 1008,
  INTERNAL_ERROR: 1011,
} as const;

export const MAX_LISTEN_MESSAGE_BYTES = PCM_PACKET_BYTES;

const startSchema = z.object({ sampleRate: z.literal(TARGET_SAMPLE_RATE) });

type Match = NonNullable<ReturnType<typeof selectRecognizedTrack>>;

type ListenResult =
  | { type: 'match'; match: Match }
  | { type: 'no-match' }
  | { type: 'error'; message: string };

export function registerListenRoute(
  server: FastifyInstance,
  catalog: TrackCatalog,
) {
  server.get('/api/listen', { websocket: true }, (socket, request) => {
    const fingerprinter = createStreamingFingerprinter();
    const matcher = createFingerprintMatcher(catalog.index);
    let started = false;
    let finished = false;
    let receivedPackets = 0;
    let previous: Match | null = null;

    const timer = setTimeout(
      () => finish({ type: 'no-match' }),
      SESSION_SECONDS * 1_000,
    );

    function finish(
      result: ListenResult,
      code: number = WEBSOCKET_CLOSE_CODES.NORMAL_CLOSURE,
    ) {
      if (finished) return;

      finished = true;
      clearTimeout(timer);

      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify(result));
      }
      socket.close(code);
    }

    socket.once('close', () => {
      finished = true;
      clearTimeout(timer);
    });

    socket.on('error', (error) => {
      request.log.error(error);
      finish(
        { type: 'error', message: 'Live connection failed.' },
        WEBSOCKET_CLOSE_CODES.INTERNAL_ERROR,
      );
    });

    socket.on('message', (data, isBinary) => {
      if (finished) return;

      if (!started) {
        try {
          if (isBinary) throw new Error('Expected a start message.');

          startSchema.parse(JSON.parse(data.toString()));
          started = true;
        } catch {
          finish(
            {
              type: 'error',
              message: 'Expected a 16000 Hz mono PCM16 stream.',
            },
            WEBSOCKET_CLOSE_CODES.POLICY_VIOLATION,
          );
        }
        return;
      }

      if (
        !isBinary ||
        !Buffer.isBuffer(data) ||
        data.byteLength !== PCM_PACKET_BYTES
      ) {
        finish(
          {
            type: 'error',
            message: 'Expected half a second of mono PCM16 samples.',
          },
          WEBSOCKET_CLOSE_CODES.POLICY_VIOLATION,
        );
        return;
      }

      try {
        receivedPackets++;
        const newFingerprints = fingerprinter.pushSamples(
          decodeMonoPcm16(data),
        );
        matcher.addFingerprints(newFingerprints);
        const match = selectRecognizedTrack(catalog, matcher.rank());

        if (
          match &&
          previous?.id === match.id &&
          Math.abs(previous.offsetFrame - match.offsetFrame) <=
            OFFSET_TOLERANCE_FRAMES &&
          match.score > previous.score
        ) {
          finish({ type: 'match', match });
          return;
        }

        previous = match;

        if (receivedPackets >= MAX_SESSION_PACKETS) {
          finish({ type: 'no-match' });
        }
      } catch (error) {
        request.log.error(error);
        finish(
          { type: 'error', message: 'Live recognition failed.' },
          WEBSOCKET_CLOSE_CODES.INTERNAL_ERROR,
        );
      }
    });
  });
}
