/**
 * Motor de sonido en vivo (Web Audio, sin archivos).
 *
 * Desactivado por defecto. El `AudioContext` se crea la primera vez que se
 * activa el sonido, dentro del gesto del usuario que lo activa (clic o tecla
 * M), como piden las políticas de reproducción automática de los navegadores.
 * Al desactivarlo se cortan los sonidos y se suspende.
 *
 * No programa nada por adelantado: `play` hace sonar un suceso en el instante
 * de audio siguiente. Quien decide cuándo es `SoundDirector`, con el progreso
 * de cada fotograma dibujado.
 */

import { createMixer, REVERB_RETURN, type Mixer } from "./mixer";
import type { SoundEvent } from "./cues";
import { DEFAULT_PALETTE, type SoundPalette } from "./timbre";
import { createVoiceBuffers, playEvent, playFinishChange, type VoiceBuffers, type VoiceTarget } from "./voices";

/** Margen entre la llamada y el sonido, en segundos (lo justo para programar los nodos). */
export const PLAY_LEAD = 0.01;
/** Separación entre varios sucesos que cruzan su umbral en el mismo fotograma, en segundos. */
export const SAME_FRAME_STAGGER = 0.03;
/** Como mucho, cuántos sucesos de un mismo fotograma se escalonan (los demás suenan con el último). */
export const MAX_STAGGERED = 4;
/** Fundido al cortar un cambio a mitad (se invierte o se apaga el sonido), en segundos. */
const CUT_FADE = 0.06;

export type AudioContextFactory = () => AudioContext;

const defaultFactory: AudioContextFactory = () => new AudioContext();

/** Bus de un cambio (ida o vuelta): se puede cortar con un fundido sin tocar el resto. */
interface Sequence {
  readonly dry: GainNode;
  readonly wet: GainNode;
  readonly sources: AudioScheduledSourceNode[];
}

export class SoundEngine {
  private context: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private buffers: VoiceBuffers | null = null;
  private sequence: Sequence | null = null;
  private palette: SoundPalette = DEFAULT_PALETTE;
  private enabledFlag = false;

  constructor(private readonly createContext: AudioContextFactory = defaultFactory) {}

  get enabled(): boolean {
    return this.enabledFlag;
  }

  /** `true` si ya existe el `AudioContext` (solo tras activar el sonido alguna vez). */
  get hasContext(): boolean {
    return this.context !== null;
  }

  /** Hora del reloj de audio, o `null` sin contexto. */
  get currentTime(): number | null {
    return this.context?.currentTime ?? null;
  }

  /**
   * Activa o desactiva el sonido. Al activarlo por primera vez crea el
   * `AudioContext`; debe llamarse desde el manejador del gesto del usuario.
   */
  setEnabled(enabled: boolean): void {
    this.enabledFlag = enabled;
    if (enabled) {
      const context = this.ensureContext();
      if (context.state !== "running") void context.resume();
      return;
    }
    this.cut();
    if (this.context && this.context.state === "running") void this.context.suspend();
  }

  /** Paleta sonora del acabado activo. */
  setPalette(palette: SoundPalette): void {
    this.palette = palette;
  }

  /** Empieza el bus de un cambio nuevo; los sonidos del anterior siguen hasta apagarse solos. */
  beginSequence(): void {
    this.sequence = null;
    // Si un cambio se invierte durante el silencio dramático, la reverberación vuelve a su nivel.
    const context = this.context;
    const returnGain = this.mixer?.reverbReturn.gain;
    if (context && returnGain) {
      returnGain.cancelScheduledValues(context.currentTime);
      returnGain.setValueAtTime(REVERB_RETURN, context.currentTime);
    }
  }

  /**
   * Hace sonar sucesos que acaban de cruzar su umbral, en orden y escalonados
   * unos milisegundos si llegan en el mismo fotograma. Devuelve la hora de
   * audio de cada uno, o `null` si el sonido está apagado.
   */
  play(events: readonly SoundEvent[]): number[] | null {
    const target = this.target();
    if (!target || events.length === 0) return target ? [] : null;
    const start = target.context.currentTime + PLAY_LEAD;
    return events.map((event, i) => {
      const when = start + Math.min(i, MAX_STAGGERED) * SAME_FRAME_STAGGER;
      playEvent(target, event, when);
      return when;
    });
  }

  /** Toque corto al cambiar de acabado (no corta el cambio en curso). */
  playFinishChange(): void {
    const context = this.context;
    const mixer = this.mixer;
    if (!this.enabledFlag || !context || !mixer) return;
    playFinishChange(
      { context, dry: mixer.dry, reverb: mixer.reverb, reverbReturn: mixer.reverbReturn, buffers: this.voiceBuffers(context), palette: this.palette, sources: [] },
      context.currentTime + PLAY_LEAD,
    );
  }

  /** Corta con un fundido corto los sonidos del cambio en curso (se invierte, diagnóstico o se apaga). */
  cut(): void {
    const sequence = this.sequence;
    const context = this.context;
    this.sequence = null;
    if (!sequence || !context) return;
    const now = context.currentTime;
    for (const bus of [sequence.dry, sequence.wet]) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + CUT_FADE);
    }
    for (const source of sequence.sources) {
      try {
        source.stop(now + CUT_FADE);
      } catch {
        // Ya estaba parada.
      }
    }
  }

  dispose(): void {
    this.cut();
    const context = this.context;
    this.mixer?.dispose();
    this.context = null;
    this.mixer = null;
    this.buffers = null;
    if (context) void context.close();
  }

  private ensureContext(): AudioContext {
    if (this.context) return this.context;
    const context = this.createContext();
    this.mixer = createMixer(context);
    this.context = context;
    return context;
  }

  private voiceBuffers(context: BaseAudioContext): VoiceBuffers {
    this.buffers ??= createVoiceBuffers(context);
    return this.buffers;
  }

  /** Destino de las voces del cambio en curso (crea su bus si hace falta). */
  private target(): VoiceTarget | null {
    const context = this.context;
    const mixer = this.mixer;
    if (!this.enabledFlag || !context || !mixer) return null;
    if (!this.sequence) {
      const dry = context.createGain();
      const wet = context.createGain();
      dry.connect(mixer.dry);
      wet.connect(mixer.reverb);
      this.sequence = { dry, wet, sources: [] };
    }
    const sequence = this.sequence;
    return {
      context,
      dry: sequence.dry,
      reverb: sequence.wet,
      reverbReturn: mixer.reverbReturn,
      buffers: this.voiceBuffers(context),
      palette: this.palette,
      sources: sequence.sources,
    };
  }
}
