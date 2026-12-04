/**
 * Graba el sonido de un ciclo completo (ida, reposo y vuelta) a archivos WAV
 * con `OfflineAudioContext`, para escucharlo sin abrir la aplicación.
 *
 *   npm run audio:render -- --out <carpeta fuera del repositorio> [--hits]
 *
 * Con `--hits` graba solo encajes aislados de cada acabado (tres pesos por
 * archivo, `encajes-<acabado>.wav`), para medir lo afinados que son.
 *
 * Usa el código de la aplicación tal cual (`src/lib/audio/offline.ts`, las
 * mismas voces, mezcla e instantes que en vivo, con 60 fotogramas por segundo
 * simulados) en Chromium sin interfaz: este script sirve los módulos de `src`
 * transpilados con TypeScript y recoge las muestras. Imprime, por grabación,
 * el pico, el nivel eficaz y los sucesos con su instante.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "http://audio.local";
const SAMPLE_RATE = 48_000;
const FPS = 60;
const HOLD_SECONDS = 1.6;
const TAIL_SECONDS = 1.8;

/** Grabaciones: los siete acabados con el coche (para compararlos) y el camión metálico y el caza infernal. */
/** Encajes aislados (`--hits`): acabados, e instante (s) y peso de cada uno. */
const HIT_FINISHES = ["low-poly-plano", "metalico-pulido", "comic", "neon", "juguete", "industrial", "infernal"] as const;
const HITS: readonly (readonly [number, number])[] = [
  [0.5, 1],
  [2, 0.35],
  [3.5, 0.7],
];

const TAKES = [
  { vehicle: "car", rig: "CAR_RIG", finish: "low-poly-plano", file: "coche-low-poly.wav" },
  { vehicle: "car", rig: "CAR_RIG", finish: "metalico-pulido", file: "coche-metalico.wav" },
  { vehicle: "car", rig: "CAR_RIG", finish: "comic", file: "coche-comic.wav" },
  { vehicle: "car", rig: "CAR_RIG", finish: "neon", file: "coche-neon.wav" },
  { vehicle: "car", rig: "CAR_RIG", finish: "juguete", file: "coche-juguete.wav" },
  { vehicle: "car", rig: "CAR_RIG", finish: "industrial", file: "coche-industrial.wav" },
  { vehicle: "car", rig: "CAR_RIG", finish: "infernal", file: "coche-infernal.wav" },
  { vehicle: "truck", rig: "TRUCK_RIG", finish: "metalico-pulido", file: "camion-metalico.wav" },
  { vehicle: "jet", rig: "JET_RIG", finish: "infernal", file: "caza-infernal.wav" },
] as const;

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

/** Ruta de un módulo de `src` a partir de un especificador de importación (`from`, relativa a la raíz). */
function resolveSpecifier(specifier: string, from: string): string {
  const base = specifier.startsWith("@/") ? `/src/${specifier.slice(2)}` : new URL(specifier, `${ORIGIN}/${from}`).pathname;
  return /\.[cm]?[jt]sx?$/.test(base) ? base : `${base}.ts`;
}

/** Transpila un módulo de `src` y reescribe sus importaciones a rutas que sirve el script. */
function transpile(path: string): string {
  const source = readFileSync(join(ROOT, path), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, isolatedModules: true },
    fileName: path,
  });
  return outputText.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])([^"']+)\2/g, (_match, head: string, quote: string, specifier: string) => {
    if (!specifier.startsWith("@/") && !specifier.startsWith(".")) throw new Error(`Importación no admitida en ${path}: ${specifier}`);
    return `${head}${quote}${resolveSpecifier(specifier, path)}${quote}`;
  });
}

/** WAV PCM de 16 bits a partir de canales en coma flotante. */
function encodeWav(channels: readonly number[][], sampleRate: number): Buffer {
  const frames = channels[0]?.length ?? 0;
  const blockAlign = channels.length * 2;
  const buffer = Buffer.alloc(44 + frames * blockAlign);
  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + frames * blockAlign, 4);
  buffer.write("WAVEfmt ", 8, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(channels.length, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * blockAlign, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(frames * blockAlign, 40);
  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (const channel of channels) {
      const value = Math.max(-1, Math.min(1, channel[i] ?? 0));
      buffer.writeInt16LE(Math.round(value * 32767), offset);
      offset += 2;
    }
  }
  return buffer;
}

function decibels(value: number): string {
  return value > 0 ? `${(20 * Math.log10(value)).toFixed(1)} dBFS` : "-inf dBFS";
}

async function main(): Promise<void> {
  const out = argument("--out");
  if (!out) throw new Error("Falta --out <carpeta>: las grabaciones van fuera del repositorio.");
  mkdirSync(out, { recursive: true });

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.route(`${ORIGIN}/**`, async (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/") {
        await route.fulfill({ contentType: "text/html", body: "<!doctype html><meta charset=utf-8><title>audio</title>" });
        return;
      }
      if (!pathname.startsWith("/src/")) {
        await route.fulfill({ status: 404, body: "" });
        return;
      }
      try {
        await route.fulfill({ contentType: "text/javascript", body: transpile(pathname.slice(1)) });
      } catch (error) {
        console.error(`No se pudo servir ${pathname}:`, error);
        await route.fulfill({ status: 500, body: "" });
      }
    });
    await page.goto(`${ORIGIN}/`);

    // Con `--hits`, solo encajes aislados de cada acabado (para medir lo afinados que son).
    if (process.argv.includes("--hits")) {
      for (const finish of HIT_FINISHES) {
        const result = await page.evaluate(
          async ({ finish, hits, sampleRate }) => {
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
            const context = new OfflineAudioContext(2, sampleRate * 5, sampleRate);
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
            hits.forEach(([at, weight], i) => {
              const event = { id: `clank-${i + 1}`, kind: "clank", threshold: 0.5, direction: 1, duration: 0.6, weight, pitch: 1, pan: 0, intensity: 1 };
              modules.playEvent(target, event, at);
            });
            const buffer = await context.startRendering();
            return { channels: [Array.from(buffer.getChannelData(0)), Array.from(buffer.getChannelData(1))], sampleRate: buffer.sampleRate };
          },
          { finish, hits: HITS, sampleRate: SAMPLE_RATE },
        );
        const file = `encajes-${finish}.wav`;
        writeFileSync(join(out, file), encodeWav(result.channels, result.sampleRate));
        console.log(`${file}: tres encajes (pesos ${HITS.map(([, w]) => w).join(", ")}) en ${HITS.map(([at]) => `${at} s`).join(", ")}`);
      }
      return;
    }
    for (const take of TAKES) {
      const result = await page.evaluate(
        async ({ take, sampleRate, fps, hold, tail }) => {
          type Windows = [number, number][];
          interface OfflineModule {
            renderCycle(options: {
              windows: Windows;
              pans: number[];
              palette: unknown;
              sampleRate: number;
              fps: number;
              hold: number;
              tail: number;
            }): Promise<{ channels: Float32Array[]; sampleRate: number; events: { time: number; event: { id: string } }[] }>;
          }
          interface PaletteModule {
            paletteFor(id: string): unknown;
          }
          type Pose = { position: [number, number, number] };
          type RigModule = Record<string, { parts: { window: [number, number]; vehicle: Pose; robot: Pose }[] }>;
          interface CuesModule {
            piecePan(vehicleX: number, robotX: number): number;
          }
          // Módulos que sirve el script (rutas del navegador, no de Node).
          const load = (path: string) => import(path) as Promise<unknown>;
          const offline = (await load("/src/lib/audio/offline.ts")) as OfflineModule;
          const palettes = (await load("/src/lib/audio/timbre.ts")) as PaletteModule;
          const rigFile = { CAR_RIG: "car", BIKE_RIG: "bike", TRUCK_RIG: "truck", JET_RIG: "jet" }[take.rig];
          const cues = (await load("/src/lib/audio/cues.ts")) as CuesModule;
          const rig = ((await load(`/src/lib/rigs/${rigFile}.ts`)) as RigModule)[take.rig];
          if (!rig) throw new Error(`Rig desconocido: ${take.rig}`);
          const rendered = await offline.renderCycle({
            windows: rig.parts.map((part) => part.window),
            pans: rig.parts.map((part) => cues.piecePan(part.vehicle.position[0], part.robot.position[0])),
            palette: palettes.paletteFor(take.finish),
            sampleRate,
            fps,
            hold,
            tail,
          });
          return {
            channels: rendered.channels.map((channel) => Array.from(channel)),
            sampleRate: rendered.sampleRate,
            events: rendered.events.map((e) => `${e.event.id}@${e.time.toFixed(2)}s`),
          };
        },
        { take, sampleRate: SAMPLE_RATE, fps: FPS, hold: HOLD_SECONDS, tail: TAIL_SECONDS },
      );
      const samples = result.channels.flat();
      const peak = samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
      const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / Math.max(1, samples.length));
      const clipped = samples.filter((v) => Math.abs(v) >= 1).length;
      const path = join(out, take.file);
      writeFileSync(path, encodeWav(result.channels, result.sampleRate));
      const seconds = (result.channels[0]?.length ?? 0) / result.sampleRate;
      console.log(`${take.file}: ${take.vehicle} · ${take.finish} · ${seconds.toFixed(2)} s · pico ${decibels(peak)} · eficaz ${decibels(rms)} · muestras saturadas ${clipped}`);
      console.log(`  sucesos: ${result.events.join(" ")}`);
    }
  } finally {
    await browser.close();
  }
}

await main();
