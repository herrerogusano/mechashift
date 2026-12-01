import { ProbeStage } from "@/components/probe/ProbeStage";

export default function HomePage() {
  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <ProbeStage />
      <header className="pointer-events-none absolute left-4 top-4 max-w-sm rounded-xl border border-white/10 bg-neutral-950/80 px-5 py-4 text-neutral-100 shadow-lg backdrop-blur-md sm:left-6 sm:top-6">
        <h1 className="text-2xl font-bold tracking-tight">MechaShift</h1>
        <p className="mt-1 text-sm text-neutral-300">
          Versión inicial: sonda de renderizado 3D. La transformación de
          vehículos en robots llegará en las próximas versiones.
        </p>
      </header>
    </main>
  );
}
