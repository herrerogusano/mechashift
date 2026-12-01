/**
 * Chispas al encajar: búfer circular de partículas con gravedad y rebote en el
 * suelo, como en el núcleo común de las referencias. El azar viene de un
 * generador con semilla, así que la simulación es reproducible.
 */

import { TAU, type Vec3 } from "@/lib/math";

/** Número máximo de chispas vivas. */
export const SPARK_CAPACITY = 260;
/** Altura a la que se esconden las chispas muertas. */
export const HIDDEN_Y = -999;
const GRAVITY = 9.8;
const FLOOR_Y = 0.02;
const BOUNCE = 0.35;
const FLOOR_FRICTION = 0.6;

export class SparkSystem {
  readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly life: Float32Array;
  private next = 0;

  constructor(
    private readonly random: () => number,
    readonly capacity: number = SPARK_CAPACITY,
  ) {
    this.positions = new Float32Array(capacity * 3).fill(HIDDEN_Y);
    this.velocities = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
  }

  /** Lanza `count` chispas desde `origin` con velocidad media `speed`. */
  emit(origin: Vec3, count: number, speed: number): void {
    for (let i = 0; i < count; i += 1) {
      const j = this.next;
      this.next = (this.next + 1) % this.capacity;
      this.positions.set(origin, j * 3);
      const theta = this.random() * TAU;
      const phi = this.random() * 0.9 + 0.2;
      const v = speed * (0.4 + this.random() * 0.8);
      this.velocities[j * 3] = Math.cos(theta) * Math.cos(phi) * v;
      this.velocities[j * 3 + 1] = Math.sin(phi) * v * 0.9;
      this.velocities[j * 3 + 2] = Math.sin(theta) * Math.cos(phi) * v;
      this.life[j] = 0.5 + this.random() * 0.6;
    }
  }

  /** Avanza la simulación `dt` segundos. Devuelve `true` si alguna chispa sigue viva. */
  update(dt: number): boolean {
    const p = this.positions;
    const v = this.velocities;
    let alive = false;
    for (let j = 0; j < this.capacity; j += 1) {
      const remaining = this.life[j] ?? 0;
      if (remaining <= 0) continue;
      const left = remaining - dt;
      this.life[j] = left;
      const x = j * 3;
      if (left <= 0) {
        p[x + 1] = HIDDEN_Y;
        continue;
      }
      alive = true;
      v[x + 1] = (v[x + 1] ?? 0) - GRAVITY * dt;
      p[x] = (p[x] ?? 0) + (v[x] ?? 0) * dt;
      p[x + 1] = (p[x + 1] ?? 0) + (v[x + 1] ?? 0) * dt;
      p[x + 2] = (p[x + 2] ?? 0) + (v[x + 2] ?? 0) * dt;
      if ((p[x + 1] ?? 0) < FLOOR_Y) {
        p[x + 1] = FLOOR_Y;
        v[x + 1] = (v[x + 1] ?? 0) * -BOUNCE;
        v[x] = (v[x] ?? 0) * FLOOR_FRICTION;
        v[x + 2] = (v[x + 2] ?? 0) * FLOOR_FRICTION;
      }
    }
    return alive;
  }
}
