declare const sampleRate: number;

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

declare function registerProcessor(
  name: string,
  processor: new () => AudioWorkletProcessor,
): void;

const SECONDS_PER_PACKET = 0.5;
const PCM16_BYTES_PER_SAMPLE = Int16Array.BYTES_PER_ELEMENT;
const PCM16_AMPLITUDE_SCALE = 32_768;
const PACKET_BYTES =
  Math.round(sampleRate * SECONDS_PER_PACKET) * PCM16_BYTES_PER_SAMPLE;

class PcmCapture extends AudioWorkletProcessor {
  private packet = new DataView(new ArrayBuffer(PACKET_BYTES));
  private offset = 0;

  process(inputs: Float32Array[][]): boolean {
    const channel = inputs[0]?.[0];

    if (channel) {
      for (const sample of channel) {
        const pcm = Math.max(
          -PCM16_AMPLITUDE_SCALE,
          Math.min(
            PCM16_AMPLITUDE_SCALE - 1,
            Math.round(sample * PCM16_AMPLITUDE_SCALE),
          ),
        );
        this.packet.setInt16(this.offset, pcm, true);
        this.offset += PCM16_BYTES_PER_SAMPLE;

        if (this.offset === PACKET_BYTES) {
          this.port.postMessage(this.packet.buffer, [this.packet.buffer]);
          this.packet = new DataView(new ArrayBuffer(PACKET_BYTES));
          this.offset = 0;
        }
      }
    }

    return true;
  }
}

registerProcessor('pcm-capture', PcmCapture);
