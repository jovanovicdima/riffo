import { useEffect, useRef, useState, type SubmitEvent } from 'react';

import {
  listenForTrack,
  requestRecognition,
  type Match,
} from './live-recognition.ts';

function App() {
  const [match, setMatch] = useState<Match | null>(null);
  const [message, setMessage] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const liveRun = useRef<AbortController | null>(null);

  useEffect(() => () => liveRun.current?.abort(), []);

  async function handleListen() {
    if (liveRun.current || isUploading) return;

    const controller = new AbortController();
    liveRun.current = controller;
    setIsListening(true);
    setMatch(null);
    setMessage('Listening...');

    try {
      const result = await listenForTrack(controller.signal);
      controller.signal.throwIfAborted();
      setMatch(result);
      setMessage(result ? '' : 'No match found. Try another part of the song.');
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(
          error instanceof Error ? error.message : 'Recognition failed.',
        );
      }
    } finally {
      liveRun.current = null;
      setIsListening(false);
    }
  }

  function handleListenClick() {
    if (liveRun.current) {
      liveRun.current.abort();
      setMessage('Listening stopped.');
      return;
    }

    void handleListen();
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isListening || isUploading) return;

    const clip = new FormData(event.currentTarget).get('clip');
    setMatch(null);
    if (!(clip instanceof File) || clip.size === 0) {
      setMessage('Choose a non-empty WAV file.');
      return;
    }

    setIsUploading(true);
    setMessage('Checking the clip...');

    try {
      const result = await requestRecognition(clip);
      setMatch(result);
      setMessage(result ? '' : 'No match found in this clip.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Recognition failed.',
      );
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="min-h-dvh bg-[#f8f7f3] px-6 text-[#22251f]">
      <div className="mx-auto max-w-md">
        <header className="border-b border-stone-300 py-5">
          <span className="text-lg font-bold tracking-tight">Riffo</span>
        </header>

        <main className="pt-16 pb-12 sm:pt-24">
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Find a song
          </h1>
          <p className="mt-3 text-stone-600">
            Play a song near your microphone.
          </p>

          <button
            type="button"
            onClick={handleListenClick}
            disabled={isUploading}
            className="cursor-pointer mt-7 min-h-11 rounded-md bg-[#254735] px-5 text-sm font-semibold text-white hover:bg-[#193628] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#254735] disabled:opacity-50"
          >
            {isListening ? 'Stop listening' : 'Listen'}
          </button>

          <div role="status">
            {message && (
              <p className="mt-4 text-sm text-stone-700">{message}</p>
            )}
            {match && (
              <div className="mt-5 border-l-2 border-[#254735] pl-4">
                <h2 className="wrap-break-word text-xl font-semibold">
                  {match.title}
                </h2>
                {match.artist && (
                  <p className="mt-1 wrap-break-word text-stone-700">
                    {match.artist}
                  </p>
                )}
                <p className="mt-1 text-xs text-stone-600">
                  Score {match.score}
                </p>
              </div>
            )}
          </div>

          <div className="mt-9 border-t border-stone-300 pt-4">
            <h2 className="w-fit text-xl cursor-pointer font-medium text-stone-700">
              Use a WAV file
            </h2>
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <input
                id="clip"
                name="clip"
                type="file"
                accept=".wav,audio/wav"
                required
                disabled={isListening || isUploading}
                className="cursor-pointer block w-full min-w-0 text-sm text-stone-700 file:mr-3 file:rounded-md file:border  file:border-stone-300 file:bg-white file:px-3 file:py-2 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isListening || isUploading}
                className="cursor-pointer min-h-11 rounded-md border border-stone-300 px-4 text-sm font-medium hover:bg-white disabled:opacity-50"
              >
                {isUploading ? 'Checking...' : 'Recognize clip'}
              </button>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
