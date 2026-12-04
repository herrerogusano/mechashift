import { expect, test } from "@playwright/test";

import { openAudioModules } from "./utils/audio-modules";

/**
 * Los encajes son impactos, no notas (revisiones 06b-r3 a r5). Se graban con
 * `OfflineAudioContext`, con el código de audio de la aplicación, todos los
 * encajes reales de cada acabado: los `clank` de la ida y los `settle` de la
 * vuelta de los cuatro rigs (53 por acabado), con sus ids, pesos, registros y
 * posiciones estéreo, cada uno en su propio contexto (sin la cola de los
 * demás). De cada uno se mide qué parte de la energía de sus medios
 * (300 Hz–4 kHz) está en sus 5 picos más fuertes (`utils/tonality.ts`). Un
 * golpe de ruido filtrado la reparte; una lámina de xilófono o una campana la
 * concentran.
 *
 * La medida se hace en el navegador (no se pasan las muestras a Node). Solo en
 * escritorio: no depende de la pantalla ni de WebGL.
 */

const FINISHES = ["low-poly-plano", "metalico-pulido", "comic", "neon", "juguete", "industrial", "infernal"] as const;
const RIGS = [
  ["car", "CAR_RIG"],
  ["bike", "BIKE_RIG"],
  ["truck", "TRUCK_RIG"],
  ["jet", "JET_RIG"],
] as const;
/** Encajes reales por acabado (ida y vuelta de los cuatro rigs). */
const EXPECTED_HITS = 53;
const SAMPLE_RATE = 48_000;
/** Duración de cada grabación: el golpe empieza en `HIT_AT` y la ventana medida acaba 0,31 s después. */
const HIT_AT = 0.02;
const HIT_SECONDS = 0.4;
/**
 * Concentración máxima de la energía de los medios en los 5 picos, en
 * cualquier encaje real. Con el código de la ronda 5, las medias van de 0,29
 * a 0,31 y el máximo de cada acabado queda entre 0,34 y 0,41 (por debajo de
 * 0,42); el ruido blanco da unos 0,17. En la ronda 2 (golpes modales), el
 * metálico daba 0,96 y el neón 0,90; con los filtros del clunk a Q 60 y la
 * caída cinco veces más larga (la mutación de la revisión 06b-r3), el
 * low-poly ya da 0,69 de media y 0,80 de máximo.
 */
const MAX_PEAK_CONCENTRATION = 0.5;

interface FinishResult {
  readonly count: number;
  readonly max: number;
  readonly worst: string;
  readonly mean: number;
}

test("todos los encajes reales de cada acabado: ninguno afinado (poca energía de los medios en sus 5 picos)", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await openAudioModules(page);
  const results = await page.evaluate(
    async ({ finishes, rigs, rate, at, seconds }) => {
      type Window = [number, number];
      interface Part {
        window: Window;
        vehicle: { position: [number, number, number] };
        robot: { position: [number, number, number] };
      }
      interface Event {
        id: string;
        kind: string;
      }
      interface Modules {
        createVoiceBuffers(context: BaseAudioContext): unknown;
        playEvent(target: unknown, event: unknown, when: number): void;
        createMixer(context: BaseAudioContext): { dry: GainNode; reverb: GainNode; reverbReturn: GainNode };
        paletteFor(id: string): unknown;
        transformScore(windows: Window[], rhythm: unknown, pans: number[]): Event[];
        revertScore(windows: Window[], rhythm: unknown, pans: number[]): Event[];
        piecePan(vehicleX: number, robotX: number): number;
        EPIC_RHYTHM: unknown;
        peakConcentration(samples: ArrayLike<number>, sampleRate: number, attack: number): number;
      }
      const load = (path: string) => import(path) as Promise<object>;
      const modules = {
        ...(await load("/src/lib/audio/voices.ts")),
        ...(await load("/src/lib/audio/mixer.ts")),
        ...(await load("/src/lib/audio/timbre.ts")),
        ...(await load("/src/lib/audio/cues.ts")),
        ...(await load("/src/lib/rhythm/epic.ts")),
        ...(await load("/tests/e2e/utils/tonality.ts")),
      } as Modules;
      const hits: { rig: string; event: Event }[] = [];
      for (const [name, exportName] of rigs) {
        const rig = ((await load(`/src/lib/rigs/${name}.ts`)) as Record<string, { parts: Part[] }>)[exportName];
        if (!rig) throw new Error(`Rig desconocido: ${exportName}`);
        const windows = rig.parts.map((part) => part.window);
        const pans = rig.parts.map((part) => modules.piecePan(part.vehicle.position[0], part.robot.position[0]));
        const events = [
          ...modules.transformScore(windows, modules.EPIC_RHYTHM, pans).filter((e) => e.kind === "clank"),
          ...modules.revertScore(windows, modules.EPIC_RHYTHM, pans).filter((e) => e.kind === "settle"),
        ];
        for (const event of events) hits.push({ rig: name, event });
      }
      const out: Record<string, { count: number; max: number; worst: string; mean: number }> = {};
      for (const finish of finishes) {
        const values = await Promise.all(
          hits.map(async ({ rig, event }) => {
            const context = new OfflineAudioContext(2, Math.round(rate * seconds), rate);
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
            modules.playEvent(target, event, at);
            const buffer = await context.startRendering();
            const left = buffer.getChannelData(0);
            const right = buffer.getChannelData(1);
            const mono = Float32Array.from(left, (v, i) => (v + (right[i] ?? 0)) / 2);
            return { id: `${rig} ${event.id}`, value: modules.peakConcentration(mono, rate, at) };
          }),
        );
        const worst = values.reduce((a, b) => (b.value > a.value ? b : a));
        out[finish] = {
          count: values.length,
          max: worst.value,
          worst: worst.id,
          mean: values.reduce((a, b) => a + b.value, 0) / values.length,
        };
      }
      return out;
    },
    { finishes: FINISHES, rigs: RIGS, rate: SAMPLE_RATE, at: HIT_AT, seconds: HIT_SECONDS },
  );
  for (const finish of FINISHES) {
    const result: FinishResult | undefined = results[finish];
    if (!result) throw new Error(`Sin resultado para ${finish}`);
    testInfo.annotations.push({
      type: `${finish}: encajes · concentración en 5 picos (media · máximo · el peor)`,
      description: `${result.count} · ${result.mean.toFixed(3)} · ${result.max.toFixed(3)} · ${result.worst}`,
    });
    expect(result.count, `${finish}: encajes reales`).toBe(EXPECTED_HITS);
    expect(result.max, `${finish}: el encaje más afinado (${result.worst})`).toBeLessThanOrEqual(MAX_PEAK_CONCENTRATION);
  }
});
