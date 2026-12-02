/**
 * Fuego del acabado infernal: partículas con vida, empuje hacia arriba y
 * remolino, trasladadas del `setup` de `docs/design/estilos/07-infernal.html`.
 * La simulación es pura (búferes y un generador con semilla); la escena solo
 * sube los búferes a la GPU.
 */

import { TAU, type Vec3 } from "@/lib/math";

/** Partículas con calidad alta (la referencia usa 2200). */
export const FIRE_CAPACITY = 2200;
/** Pasos de emisión por segundo con calidad alta. */
export const FIRE_EMIT_RATE = 60;
/** Máximo de pasos de emisión por fotograma (evita ráfagas tras un parón). */
const MAX_EMIT_STEPS = 4;
/** Altura a la que se esconden las partículas muertas. */
export const FIRE_HIDDEN_Y = -999;

export interface EmitOptions {
  readonly spread?: number;
  readonly size?: number;
  readonly up?: number;
  readonly life?: number;
  readonly jitter?: number;
  readonly vx?: number;
  readonly vz?: number;
  /** Brasa: sube despacio, vive más y no cambia de color. */
  readonly ember?: boolean;
}

/** Dónde arde el robot en cada fotograma. */
export interface FireSources {
  /** Posición mundial de las cuatro ruedas (llamas siempre). */
  readonly wheels: readonly Vec3[];
  /** Posición mundial de las manos (llamas en modo robot). */
  readonly hands: readonly Vec3[];
  /** Posición mundial de la coronilla (llamas en modo robot). */
  readonly head: Vec3 | null;
  /** Posición mundial de cada pieza (chispazos mientras se transforma). */
  readonly parts: readonly Vec3[];
}

export class FireSystem {
  readonly positions: Float32Array;
  readonly life: Float32Array;
  readonly size: Float32Array;
  readonly kind: Float32Array;
  private readonly velocities: Float32Array;
  private readonly maxLife: Float32Array;
  private next = 0;
  private accumulator = 0;

  constructor(
    private readonly random: () => number,
    readonly capacity: number = FIRE_CAPACITY,
    private readonly emitRate: number = FIRE_EMIT_RATE,
  ) {
    this.positions = new Float32Array(capacity * 3).fill(FIRE_HIDDEN_Y);
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity).fill(1);
    this.size = new Float32Array(capacity);
    this.kind = new Float32Array(capacity);
  }

  emit(x: number, y: number, z: number, count: number, options: EmitOptions = {}): void {
    const rnd = this.random;
    const spread = options.spread ?? 0.12;
    const up = options.up ?? 1.6;
    const jitter = options.jitter ?? 0.35;
    for (let i = 0; i < count; i += 1) {
      const j = this.next;
      this.next = (this.next + 1) % this.capacity;
      const k = j * 3;
      this.positions[k] = x + (rnd() - 0.5) * spread;
      this.positions[k + 1] = y + (rnd() - 0.5) * spread * 0.6;
      this.positions[k + 2] = z + (rnd() - 0.5) * spread;
      this.velocities[k] = (rnd() - 0.5) * jitter + (options.vx ?? 0);
      this.velocities[k + 1] = up * (0.6 + rnd() * 0.8);
      this.velocities[k + 2] = (rnd() - 0.5) * jitter + (options.vz ?? 0);
      this.maxLife[j] = (options.life ?? 0.7) * (0.6 + rnd() * 0.8);
      this.life[j] = 1;
      this.size[j] = (options.size ?? 0.32) * (0.6 + rnd() * 0.8);
      this.kind[j] = options.ember ? 1 : 0;
    }
  }

  /** Anillo de llamas al encajar (`onLock` de la referencia). */
  burst(perPoint: number): void {
    const points = 40;
    for (let i = 0; i < points; i += 1) {
      const a = (i / points) * TAU;
      this.emit(Math.cos(a) * 1.2, 0.2, Math.sin(a) * 1.2, perPoint, {
        spread: 0.3,
        size: 0.6,
        up: 3.2,
        life: 0.9,
        vx: Math.cos(a) * 1.5,
        vz: Math.sin(a) * 1.5,
      });
    }
  }

  /**
   * Un fotograma: emite según las fuentes (a `emitRate` pasos por segundo) y
   * avanza la simulación `dt` segundos.
   */
  update(dt: number, elapsed: number, progress: number, moving: boolean, sources: FireSources): void {
    const rnd = this.random;
    this.accumulator += dt;
    const stepTime = 1 / this.emitRate;
    const steps = Math.min(MAX_EMIT_STEPS, Math.floor(this.accumulator / stepTime));
    this.accumulator -= steps * stepTime;
    const robot = progress > 0.5;
    for (let s = 0; s < steps; s += 1) {
      // Llamas en las cuatro ruedas, estén donde estén
      for (const w of sources.wheels) this.emit(w[0], w[1] + 0.2, w[2], 2, { spread: 0.35, size: 0.3, up: 1.6, life: 0.5 });
      if (robot) {
        for (const h of sources.hands) this.emit(h[0], h[1], h[2], 2, { spread: 0.2, size: 0.32, life: 0.5 });
        const head = sources.head;
        if (head) {
          this.emit(head[0], head[1], head[2] - 0.05, 1 + Math.round(2 * progress), { spread: 0.2, size: 0.3, up: 2, life: 0.5 });
        }
      }
      if (moving) {
        for (const p of sources.parts) {
          if (rnd() < 0.06) this.emit(p[0], p[1], p[2], 1, { spread: 0.3, size: 0.35, life: 0.45 });
        }
      }
      if (rnd() < 0.5) {
        this.emit((rnd() - 0.5) * 7, 0.05, (rnd() - 0.5) * 7, 1, {
          ember: true,
          size: 0.06,
          up: 0.9,
          life: 2.6,
          jitter: 0.5,
          spread: 0.1,
        });
      }
    }
    const p = this.positions;
    const v = this.velocities;
    for (let j = 0; j < this.capacity; j += 1) {
      const remaining = this.life[j] ?? 0;
      if (remaining <= 0) continue;
      const left = remaining - dt / (this.maxLife[j] ?? 1);
      const k = j * 3;
      if (left <= 0) {
        this.life[j] = 0;
        p[k + 1] = FIRE_HIDDEN_Y;
        continue;
      }
      this.life[j] = left;
      const y = p[k + 1] ?? 0;
      v[k] = (v[k] ?? 0) + Math.sin(y * 3 + elapsed * 4 + j) * 0.8 * dt;
      v[k + 2] = (v[k + 2] ?? 0) + Math.cos(y * 2.6 + elapsed * 3 + j) * 0.8 * dt;
      v[k + 1] = (v[k + 1] ?? 0) + ((this.kind[j] ?? 0) > 0.5 ? 0.1 : 1.2) * dt;
      p[k] = (p[k] ?? 0) + (v[k] ?? 0) * dt;
      p[k + 1] = y + (v[k + 1] ?? 0) * dt;
      p[k + 2] = (p[k + 2] ?? 0) + (v[k + 2] ?? 0) * dt;
    }
  }

  /** Partículas vivas. */
  aliveCount(): number {
    let alive = 0;
    for (let j = 0; j < this.capacity; j += 1) if ((this.life[j] ?? 0) > 0) alive += 1;
    return alive;
  }
}
