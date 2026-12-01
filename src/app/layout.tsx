import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "MechaShift",
  description: "Vehículos low-poly que se transforman en robots en 3D.",
};

export const viewport: Viewport = {
  themeColor: "#10141c",
  colorScheme: "dark",
};

// Tipo explícito en lugar de `LayoutProps<"/">`: ese tipo lo genera `next build`
// en `.next/types` y `npm run typecheck` debe funcionar en un clon limpio.
export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
