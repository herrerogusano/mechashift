/**
 * Detecta cuándo la GPU ha terminado de verdad el primer fotograma.
 *
 * `gl.render()` solo encola órdenes: el trabajo caro del primer fotograma
 * (compilar los shaders y crear los pipelines de cada material, de la sombra y
 * de las chispas) ocurre después, en el proceso de la GPU. Con WebGL por
 * software (SwiftShader) ese trabajo bloquea la producción de fotogramas
 * durante uno o dos segundos justo después de la carga: medido en Linux, un
 * único hueco de 1,3–2,1 s entre fotogramas unos 0,35 s después del primer
 * render, haya o no interacción.
 *
 * Se inserta una barrera (`fenceSync`) tras el primer render y se consulta,
 * sin bloquear, en los fotogramas siguientes. La escena solo se declara lista
 * cuando la barrera se ha señalizado, es decir, cuando ese trabajo ha terminado.
 */
export class GpuReadyProbe {
  private sync: WebGLSync | null = null;
  private done = false;

  /**
   * Llamar tras cada render. Devuelve `true` una sola vez: en el primer
   * fotograma en el que la GPU ya ha completado el primer render.
   */
  afterRender(context: WebGLRenderingContext | WebGL2RenderingContext): boolean {
    if (this.done) return false;
    if (typeof WebGL2RenderingContext === "undefined" || !(context instanceof WebGL2RenderingContext)) {
      // Sin WebGL 2 no hay barreras: se da por listo tras el primer render.
      this.done = true;
      return true;
    }
    if (!this.sync) {
      this.sync = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      context.flush();
      if (this.sync) return false;
      this.done = true;
      return true;
    }
    const status: unknown = context.getSyncParameter(this.sync, context.SYNC_STATUS);
    if (status !== context.SIGNALED && !context.isContextLost()) return false;
    context.deleteSync(this.sync);
    this.sync = null;
    this.done = true;
    return true;
  }

  dispose(context: WebGLRenderingContext | WebGL2RenderingContext): void {
    if (this.sync && context instanceof WebGL2RenderingContext) context.deleteSync(this.sync);
    this.sync = null;
  }
}
