/**
 * Grabación de un ciclo completo con `OfflineAudioContext`: las mismas voces,
 * la misma mezcla y los mismos instantes que en vivo (simulación fotograma a
 * fotograma a 60 por segundo). La usa `scripts/render-audio.ts` para escuchar
 * el sonido sin abrir la aplicación.
 */

import { MAX_STAGGERED, PLAY_LEAD, SAME_FRAME_STAGGER } from "./engine";
import { createMixer } from "./mixer";
import { simulateCycle, type SimulatedEvent } from "./simulate";
import type { SoundPalette } from "./timbre";
import { createVoiceBuffers, playEvent } from "./voices";

type Window = readonly [number, number];

export interface RenderOptions {
  readonly windows: readonly Window[];
  /** Posición estéreo de cada pieza. */
  readonly pans?: readonly number[];
  readonly palette: SoundPalette;
  readonly sampleRate: number;
  /** Fotogramas por segundo simulados. */
  readonly fps: number;
  /** Segundos en reposo como robot antes de volver. */
  readonly hold: number;
  /** Segundos de cola tras la vuelta. */
  readonly tail: number;
}

export interface RenderResult {
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
  readonly events: readonly SimulatedEvent[];
}

export async function renderCycle(options: RenderOptions): Promise<RenderResult> {
  const cycle = simulateCycle(options.windows, { fps: options.fps, hold: options.hold, pans: options.pans });
  const seconds = cycle.end + options.tail;
  const context = new OfflineAudioContext(2, Math.ceil(seconds * options.sampleRate), options.sampleRate);
  const mixer = createMixer(context);
  const target = {
    context,
    dry: mixer.dry,
    reverb: mixer.reverb,
    reverbReturn: mixer.reverbReturn,
    buffers: createVoiceBuffers(context),
    palette: options.palette,
    sources: [],
  };
  // Como en vivo: los sucesos de un mismo fotograma, escalonados.
  let frameTime = -1;
  let index = 0;
  for (const { time, event } of cycle.events) {
    index = time === frameTime ? index + 1 : 0;
    frameTime = time;
    playEvent(target, event, time + PLAY_LEAD + Math.min(index, MAX_STAGGERED) * SAME_FRAME_STAGGER);
  }
  const buffer = await context.startRendering();
  return {
    channels: [buffer.getChannelData(0), buffer.getChannelData(1)],
    sampleRate: buffer.sampleRate,
    events: cycle.events,
  };
}
