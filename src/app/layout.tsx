import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import "./globals.css";

// Fuentes de la maqueta 05, servidas desde la propia aplicación: los archivos salen de los
// paquetes de Fontsource instalados con npm, así que ni el build ni la página dependen de red.
const spaceGrotesk = localFont({
  src: "../../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  variable: "--font-grotesk",
  weight: "300 700",
  display: "swap",
});

const inter = localFont({
  src: "../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

const jetBrainsMono = localFont({
  src: "../../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-mono",
  weight: "100 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MechaShift",
  description: "Vehículos low-poly que se transforman en robots en 3D.",
};

export const viewport: Viewport = {
  themeColor: "#0d0f14",
  colorScheme: "dark",
};

// Tipo explícito en lugar de `LayoutProps<"/">`: ese tipo lo genera `next build`
// en `.next/types` y `npm run typecheck` debe funcionar en un clon limpio.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es" className={`h-full antialiased ${spaceGrotesk.variable} ${inter.variable} ${jetBrainsMono.variable}`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
