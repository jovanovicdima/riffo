import websocket from '@fastify/websocket';
import Fastify from 'fastify';
import { MAX_LISTEN_MESSAGE_BYTES, registerListenRoute } from './listen.ts';
import { disconnectDatabase } from './prisma/client.ts';
import { loadTrackCatalog, recognizeTrack } from './services/tracks.ts';

const MAX_WAV_BYTES = 4_000_000;

const server = Fastify({ logger: true });

server.addHook('onClose', disconnectDatabase);

server.addContentTypeParser(
  'audio/wav',
  { parseAs: 'buffer' },
  (_request, body, done) => done(null, body),
);

try {
  await server.register(websocket, {
    options: { maxPayload: MAX_LISTEN_MESSAGE_BYTES },
  });
  const catalog = await loadTrackCatalog();
  registerListenRoute(server, catalog);

  server.post(
    '/api/recognize',
    { bodyLimit: MAX_WAV_BYTES },
    async (request, reply) => {
      if (!Buffer.isBuffer(request.body)) {
        return reply
          .code(415)
          .send({ error: 'Send a WAV file with Content-Type audio/wav.' });
      }

      const result = recognizeTrack(request.body, catalog);

      if (result.kind === 'invalid-wav') {
        return reply
          .code(400)
          .send({ error: 'Expected a 16-bit PCM WAV file.' });
      }

      return { match: result.match };
    },
  );

  server.get('/api/health', async () => ({
    service: 'riffo-backend',
    status: 'ok',
  }));

  await server.listen({ host: '127.0.0.1', port: 4310 });
} catch (error) {
  server.log.error(error);
  await server.close();
  process.exitCode = 1;
}
