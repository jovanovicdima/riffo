import captureWorkletUrl from './worklets/pcm-capture.worklet.ts?worker&url';

const LIVE_SAMPLE_RATE = 16_000;
const SESSION_TIMEOUT_MS = 25_000;
const MAX_QUEUED_PACKETS = 4;

export type Match = {
  id: string;
  title: string;
  artist: string | null;
  offsetFrame: number;
  offsetSeconds: number;
  score: number;
};

type RecognitionResponse = {
  match?: Match | null;
  error?: string;
  message?: string;
};

type ListenResult =
  | { type: 'match'; match: Match }
  | { type: 'no-match' }
  | { type: 'error'; message: string };

export async function requestRecognition(wav: Blob): Promise<Match | null> {
  const response = await fetch('/api/recognize', {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: wav,
  });
  const data = (await response
    .json()
    .catch(() => null)) as RecognitionResponse | null;

  if (!response.ok || !data) {
    throw new Error(data?.error ?? data?.message ?? 'Recognition failed.');
  }

  return data.match ?? null;
}

export async function listenForTrack(
  signal: AbortSignal,
): Promise<Match | null> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access requires HTTPS or localhost.');
  }

  const context = new AudioContext({ sampleRate: LIVE_SAMPLE_RATE });
  let stream: MediaStream | null = null;
  let socket: WebSocket | null = null;
  let capture: AudioWorkletNode | null = null;

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    signal.throwIfAborted();
    await context.audioWorklet.addModule(captureWorkletUrl);
    signal.throwIfAborted();

    const source = context.createMediaStreamSource(stream);
    const worklet = new AudioWorkletNode(context, 'pcm-capture', {
      channelCount: 1,
      channelCountMode: 'explicit',
    });
    capture = worklet;

    const url = new URL('/api/listen', window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const connection = new WebSocket(url);
    socket = connection;

    const listenSignal = AbortSignal.any([
      signal,
      AbortSignal.timeout(SESSION_TIMEOUT_MS),
    ]);
    listenSignal.throwIfAborted();

    return await new Promise<Match | null>((resolve, reject) => {
      function cancel() {
        if (signal.aborted) reject(signal.reason);
        else resolve(null);
      }

      listenSignal.addEventListener('abort', cancel, { once: true });

      connection.addEventListener(
        'close',
        () => {
          listenSignal.removeEventListener('abort', cancel);
          reject(
            new Error('The live connection closed before a result arrived.'),
          );
        },
        { once: true },
      );

      connection.addEventListener(
        'error',
        () => {
          reject(
            new Error('Could not connect to the live recognition server.'),
          );
        },
        { once: true },
      );

      connection.addEventListener(
        'open',
        () => {
          if (listenSignal.aborted) return;

          connection.send(JSON.stringify({ sampleRate: context.sampleRate }));
          source.connect(worklet);
          worklet.connect(context.destination);
          context.resume().catch(reject);
        },
        { once: true },
      );

      worklet.port.onmessage = ({ data }: MessageEvent<ArrayBuffer>) => {
        if (listenSignal.aborted || connection.readyState !== WebSocket.OPEN) {
          return;
        }

        if (connection.bufferedAmount > data.byteLength * MAX_QUEUED_PACKETS) {
          reject(new Error('The network is too slow for live recognition.'));
          return;
        }
        connection.send(data);
      };

      connection.addEventListener(
        'message',
        ({ data }: MessageEvent<string>) => {
          try {
            const result = JSON.parse(data) as ListenResult;
            if (result.type === 'match') {
              resolve(result.match);
            } else if (result.type === 'no-match') {
              resolve(null);
            } else {
              reject(new Error(result.message));
            }
          } catch {
            reject(
              new Error('Invalid response from the live recognition server.'),
            );
          }
        },
      );
    });
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
    if (capture) {
      capture.port.onmessage = null;
      capture.disconnect();
    }
    socket?.close();
    await context.close();
  }
}
