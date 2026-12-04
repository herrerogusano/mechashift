import { expect, test } from "@playwright/test";

import { openAudioModules } from "./utils/audio-modules";
import { peakConcentration } from "./utils/tonality";

/**
 * Los encajes son impactos, no notas (revisiones 06b-r3 y r4): se graba con
 * `OfflineAudioContext` el encaje (`clank`) de cada acabado con el código de
 * audio de la aplicación, en tres pesos, y se mide qué parte de la energía de
 * sus medios (300 Hz–4 kHz) está en sus 5 picos más fuertes. Un golpe de ruido
 * filtrado la reparte; una lámina de xilófono o una campana la concentran.
 *
 * Solo en escritorio: no depende de la pantalla ni de WebGL.
 */

const FINISHES = ["low-poly-plano", "metalico-pulido", "comic", "neon", "juguete", "industrial", "infernal"] as const;
/** Instantes y pesos de los tres encajes grabados (separados para medirlos sueltos). */
const HITS = [
  { at: 0.5, weight: 1 },
  { at: 2, weight: 0.35 },
  { at: 3.5, weight: 0.7 },
] as const;
const SAMPLE_RATE = 48_000;
/**
 * Concentración máxima de la energía de los medios en los 5 picos. Con el
 * código de la ronda 4, los siete acabados quedan entre el 0,2 y el 0,44; el
 * ruido blanco da unos 0,17. En la ronda 2 (golpes modales), el metálico daba
 * 0,96 y el neón 0,90; con los filtros del clunk a Q 60 y la caída cinco veces
 * más larga (la mutación de la revisión 06b-r3), 0,65–0,77 ya en el low-poly.
 */
const MAX_PEAK_CONCENTRATION = 0.5;

test("cada acabado: el encaje no está afinado (poca energía de los medios en sus 5 picos)", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await openAudioModules(page);
  for (const finish of FINISHES) {
    const samples = await page.evaluate(
      async ({ finish, hits, rate }) => {
        interface Modules {
          createVoiceBuffers(context: BaseAudioContext): unknown;
          playEvent(target: unknown, event: unknown, when: number): void;
          createMixer(context: BaseAudioContext): { dry: GainNode; reverb: GainNode; reverbReturn: GainNode };
          paletteFor(id: string): unknown;
        }
        const load = (path: string) => import(path) as Promise<unknown>;
        const modules = {
          ...((await load("/src/lib/audio/voices.ts")) as object),
          ...((await load("/src/lib/audio/mixer.ts")) as object),
          ...((await load("/src/lib/audio/timbre.ts")) as object),
        } as Modules;
        const context = new OfflineAudioContext(2, rate * 5, rate);
        const mixer = modules.createMixer(context);
        const target = {
          context,
          dry: mixer.dry,
          reverb: mixer.reverb,
          reverbReturn: mixer.reverbReturn,
          buffers: modules.createVoiceBuffers(context),
          palette: modules.paletteFor(finish),
          sources: [],
        };
        hits.forEach(({ at, weight }, i) => {
          const event = { id: `clank-${i + 1}`, kind: "clank", threshold: 0.5, direction: 1, duration: 0.6, weight, pitch: 1, pan: 0, intensity: 1 };
          modules.playEvent(target, event, at);
        });
        const buffer = await context.startRendering();
        const left = buffer.getChannelData(0);
        const right = buffer.getChannelData(1);
        return Array.from(left, (v, i) => (v + (right[i] ?? 0)) / 2);
      },
      { finish, hits: HITS, rate: SAMPLE_RATE },
    );
    const values = HITS.map(({ at }) => peakConcentration(samples, SAMPLE_RATE, at));
    testInfo.annotations.push({ type: `${finish}: energía de los medios en los 5 picos (por encaje)`, description: values.map((v) => v.toFixed(3)).join(" · ") });
    for (const [i, value] of values.entries()) {
      expect(value, `${finish}, encaje ${i + 1}: concentración en 5 picos`).toBeLessThanOrEqual(MAX_PEAK_CONCENTRATION);
    }
  }
});
