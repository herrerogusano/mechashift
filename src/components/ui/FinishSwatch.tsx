"use client";

import { useId, type ReactNode } from "react";

import { getFinish, type FinishId } from "@/lib/finishes";

/**
 * Miniatura de un acabado: la misma pieza low-poly (un cubo en perspectiva
 * isométrica) con el estilo de cada acabado, sobre el fondo de su escena. Es
 * una muestra de material (facetas planas, chapa pulida, contorno y trama de
 * cómic, aristas de luz, plástico brillante, chapa con franjas de aviso y
 * remaches, roca con grietas de lava), no una combinación de colores: no sigue
 * a las zonas de color del usuario.
 */

/** Caras del cubo (lienzo de 48 × 32). */
const TOP = "24,3 37,10 24,17 11,10";
const LEFT = "11,10 24,17 24,29 11,22";
const RIGHT = "24,17 37,10 37,22 24,29";
/** Aristas visibles del cubo. */
const EDGES = "M11 10 L24 3 L37 10 L37 22 L24 29 L11 22 Z M11 10 L24 17 L37 10 M24 17 L24 29";

type Ids = (name: string) => string;

function Shadow({ opacity = 0.28 }: { readonly opacity?: number }) {
  return <ellipse cx="24" cy="29.2" rx="15" ry="2.6" fill="#000" opacity={opacity} />;
}

const ART: Readonly<Record<FinishId, (id: Ids) => ReactNode>> = {
  // Facetas planas: cada cara partida en dos triángulos con tonos distintos.
  "low-poly-plano": () => (
    <>
      <Shadow opacity={0.2} />
      <polygon points="24,3 37,10 24,17" fill="#F68C6F" />
      <polygon points="24,3 24,17 11,10" fill="#F07A5C" />
      <polygon points="11,10 24,17 11,22" fill="#D94E33" />
      <polygon points="24,17 24,29 11,22" fill="#C8432A" />
      <polygon points="24,17 37,10 37,22" fill="#A8371F" />
      <polygon points="24,17 37,22 24,29" fill="#97301B" />
      <polygon points="30.5,13.5 37,10 37,15" fill="#FFD166" />
    </>
  ),
  // Chapa pulida: degradados fuertes y un reflejo blanco que cruza las caras.
  "metalico-pulido": (id) => (
    <>
      <defs>
        <linearGradient id={id("top")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5D80E0" />
          <stop offset="0.45" stopColor="#F2F6FC" />
          <stop offset="1" stopColor="#2C58CF" />
        </linearGradient>
        <linearGradient id={id("left")} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1A4FD6" />
          <stop offset="1" stopColor="#082773" />
        </linearGradient>
        <linearGradient id={id("right")} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#051845" />
          <stop offset="1" stopColor="#1B3F9E" />
        </linearGradient>
      </defs>
      <Shadow opacity={0.45} />
      <polygon points={TOP} fill={`url(#${id("top")})`} />
      <polygon points={LEFT} fill={`url(#${id("left")})`} />
      <polygon points={RIGHT} fill={`url(#${id("right")})`} />
      <polygon points="14,11.7 17.5,13.7 17.5,25.7 14,23.7" fill="#FFFFFF" opacity="0.55" />
      <polygon points="18.6,14.3 19.8,15 19.8,27 18.6,26.3" fill="#FFFFFF" opacity="0.35" />
      <path d="M24 0.6 L24.7 2.4 L26.5 3 L24.7 3.6 L24 5.4 L23.3 3.6 L21.5 3 L23.3 2.4 Z" fill="#FFFFFF" />
    </>
  ),
  // Cómic: dos tonos planos, contorno negro grueso y trama de puntos en la sombra.
  comic: (id) => (
    <>
      <defs>
        <pattern id={id("dots")} width="2.4" height="2.4" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1.2" r="0.62" fill="#14121F" opacity="0.55" />
        </pattern>
      </defs>
      <polygon points={TOP} fill="#FFE77A" />
      <polygon points={LEFT} fill="#FFD23F" />
      <polygon points={RIGHT} fill="#F0A800" />
      <polygon points={RIGHT} fill={`url(#${id("dots")})`} />
      <polygon points="11,15 24,22 24,25 11,18" fill="#FF3B5C" />
      <path d={EDGES} fill="none" stroke="#14121F" strokeWidth="1.7" strokeLinejoin="round" />
    </>
  ),
  // Neón: chapa negra con aristas de luz cian y una magenta, con resplandor, sobre la rejilla.
  neon: (id) => (
    <>
      <defs>
        <filter id={id("glow")} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.1" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <path d="M2 30 L46 30 M8 26.5 L40 26.5 M14 32 L20 25 M34 32 L28 25" stroke="#1A6CFF" strokeWidth="0.5" opacity="0.55" />
      <polygon points={TOP} fill="#10141F" />
      <polygon points={LEFT} fill="#0B0E16" />
      <polygon points={RIGHT} fill="#06080D" />
      <g filter={`url(#${id("glow")})`} fill="none" strokeLinejoin="round">
        <path d={EDGES} stroke="#19F0FF" strokeWidth="1" />
        <path d="M24 17 L24 29" stroke="#FF3DF2" strokeWidth="1.2" />
      </g>
    </>
  ),
  // Juguete: plástico de esquinas redondeadas, muy brillante, con un botón azul.
  juguete: () => (
    <>
      <Shadow opacity={0.18} />
      <g strokeLinejoin="round" strokeWidth="2.6">
        <polygon points={TOP} fill="#FF7E8A" stroke="#FF7E8A" />
        <polygon points={LEFT} fill="#FF4757" stroke="#FF4757" />
        <polygon points={RIGHT} fill="#D9364A" stroke="#D9364A" />
      </g>
      <ellipse cx="22" cy="9.2" rx="5.2" ry="2.1" fill="#FFFFFF" opacity="0.75" transform="rotate(-8 22 9.2)" />
      <path d="M13 12.6 Q13.2 18 15.4 20.6" stroke="#FFFFFF" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity="0.7" />
      <circle cx="30.8" cy="19.8" r="2.6" fill="#2F6FED" />
      <circle cx="30.1" cy="19.1" r="0.8" fill="#FFFFFF" opacity="0.8" />
    </>
  ),
  // Mecha industrial: chapa ocre gastada, franjas de aviso y remaches.
  industrial: (id) => (
    <>
      <defs>
        <pattern id={id("hazard")} width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="1.6" height="3.2" fill="#F2B705" />
          <rect x="1.6" width="1.6" height="3.2" fill="#1C1D1F" />
        </pattern>
      </defs>
      <Shadow opacity={0.4} />
      <polygon points={TOP} fill="#D69038" />
      <polygon points={LEFT} fill="#C8781E" />
      <polygon points={RIGHT} fill="#985810" />
      <polygon points="24,23 37,16 37,22 24,29" fill={`url(#${id("hazard")})`} />
      <path d={EDGES} fill="none" stroke="#3B3E42" strokeWidth="0.9" strokeLinejoin="round" />
      {[
        [18, 10],
        [24, 6.6],
        [30, 10],
        [24, 13.4],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="0.9" fill="#3B3E42" />
      ))}
      <circle cx="14" cy="14" r="0.8" fill="#3B3E42" />
      <circle cx="14" cy="19.5" r="0.8" fill="#3B3E42" />
    </>
  ),
  // Infernal: roca oscura con grietas de lava que brillan y un resplandor debajo.
  infernal: (id) => (
    <>
      <defs>
        <radialGradient id={id("ember")} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FF5A1A" stopOpacity="0.75" />
          <stop offset="1" stopColor="#FF3A0A" stopOpacity="0" />
        </radialGradient>
        <filter id={id("lava")} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="0.9" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <ellipse cx="24" cy="28.5" rx="19" ry="5" fill={`url(#${id("ember")})`} />
      <polygon points={TOP} fill="#3D2A24" />
      <polygon points={LEFT} fill="#2A1D18" />
      <polygon points={RIGHT} fill="#1C1310" />
      <g filter={`url(#${id("lava")})`} fill="none" stroke="#FF6A1A" strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 7.8 L19 10.6 L21.5 9.4 L27 12.4" />
        <path d="M13 13 L16.5 17.5 L15.4 21 L19 24.8" />
        <path d="M29.5 21 L32.8 17.6 L35.6 18.4" />
      </g>
    </>
  ),
};

interface FinishSwatchProps {
  readonly finishId: FinishId;
  readonly className?: string;
}

/** Miniatura decorativa (el nombre accesible lo pone el control que la contiene). */
export function FinishSwatch({ finishId, className }: FinishSwatchProps) {
  // Identificadores únicos de degradados, tramas y filtros (la misma miniatura puede salir dos
  // veces), solo con caracteres seguros dentro de `url(#…)`.
  const prefix = `sw${useId().replace(/[^A-Za-z0-9_-]/g, "")}-${finishId}`;
  const id: Ids = (name) => `${prefix}-${name}`;
  return (
    <span className={className} style={{ background: getFinish(finishId).background }} aria-hidden="true" data-swatch={finishId}>
      <svg viewBox="0 0 48 32" focusable="false">
        {ART[finishId](id)}
      </svg>
    </span>
  );
}
