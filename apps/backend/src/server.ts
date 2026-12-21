import Fastify from 'fastify';

const server = Fastify({ logger: true });

server.get('/api/health', async () => ({
  service: 'riffo-backend',
  status: 'ok',
}));

try {
  await server.listen({ host: '127.0.0.1', port: 4310 });
} catch (error) {
  server.log.error(error);
  process.exitCode = 1;
}
