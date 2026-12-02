import { describe, expect, it } from "vitest";

import { FINISH_IDS, getFinish } from "@/lib/finishes";

import { COLOR_ZONES, isHexColor, parseHexColor, serializeZoneColors, withZoneColor, ZONE_LABELS } from "./colors";

describe("validación de colores hexadecimales", () => {
  it.each([
    ["#E4573D", "#E4573D"],
    ["#e4573d", "#E4573D"],
    ["e4573d", "#E4573D"],
    ["E4573D", "#E4573D"],
    ["#aBcDeF", "#ABCDEF"],
    ["  #7af0ff  ", "#7AF0FF"],
    ["000000", "#000000"],
    ["#FFFFFF", "#FFFFFF"],
  ])("acepta %j como %s", (input, expected) => {
    expect(parseHexColor(input)).toBe(expected);
    expect(isHexColor(input)).toBe(true);
  });

  it.each([
    ["", "vacío"],
    ["   ", "solo espacios"],
    ["#", "solo almohadilla"],
    ["#FFF", "3 dígitos"],
    ["fff", "3 dígitos sin almohadilla"],
    ["#E4573", "5 dígitos"],
    ["#E4573D0", "7 dígitos"],
    ["#E4573DFF", "8 dígitos (con alfa)"],
    ["E4573DFF", "8 dígitos sin almohadilla"],
    ["#E4573G", "carácter no hexadecimal"],
    ["#ZZZZZZ", "letras fuera de rango"],
    ["##E4573D", "doble almohadilla"],
    ["#E4 57 3D", "espacios internos"],
    ["rgb(1,2,3)", "otra notación"],
    ["#ÉÁÍÓÚÑ", "letras con tilde"],
  ])("rechaza %j (%s)", (input) => {
    expect(parseHexColor(input)).toBeNull();
    expect(isHexColor(input)).toBe(false);
  });
});

describe("zonas de color", () => {
  it("son cuatro, en el orden carrocería, detalles, acento y luces, con sus nombres en español", () => {
    expect(COLOR_ZONES).toEqual(["body", "details", "accent", "lights"]);
    expect(COLOR_ZONES.map((zone) => ZONE_LABELS[zone])).toEqual(["Carrocería", "Detalles", "Acento", "Luces"]);
  });

  it("data-colors son los cuatro hexadecimales normalizados separados por comas", () => {
    expect(serializeZoneColors({ body: "#e4573d", details: "33414F", accent: "#FFD166", lights: "#7af0ff" })).toBe(
      "#E4573D,#33414F,#FFD166,#7AF0FF",
    );
  });

  it("withZoneColor cambia solo la zona pedida", () => {
    const base = getFinish("low-poly-plano").defaultColors;
    const next = withZoneColor(base, "accent", "#000000");
    expect(next).toEqual({ ...base, accent: "#000000" });
    expect(base.accent).toBe("#FFD166");
  });

  it.each(FINISH_IDS)("los colores por defecto de %s son hexadecimales válidos ya normalizados", (id) => {
    const colors = getFinish(id).defaultColors;
    for (const zone of COLOR_ZONES) expect(parseHexColor(colors[zone]), zone).toBe(colors[zone]);
  });
});
