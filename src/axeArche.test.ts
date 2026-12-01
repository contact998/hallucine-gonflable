import { describe, expect, it } from "vitest";
import { axeArcheParametrique } from "./axeArche.js";

describe("axe paramétrique des arches", () => {
  it("pose une arche rectangulaire au sol aux cotes extérieures de la 4 m", () => {
    const axe = axeArcheParametrique("droite", 4, 2.6, 0.45, { anglesDroits: true });
    expect(axe).toEqual([[-1.775, 0], [-1.775, 2.375], [1.775, 2.375], [1.775, 0]]);
  });

  it("centre l'arche ronde, avec ses deux extrémités au sol et un sommet exact", () => {
    const axe = axeArcheParametrique("ronde", 4, 2.2, 0.4, { anglesDroits: false });
    expect(axe[0]).toEqual([-1.8, 0]);
    expect(axe.at(-1)).toEqual([1.8, 0]);
    expect(axe[(axe.length - 1) / 2]).toEqual([0, 2]);
    for (const [i, [x, z]] of axe.entries()) {
      const [xOppose, zOppose] = axe[axe.length - 1 - i];
      expect(x).toBeCloseTo(-xOppose);
      expect(z).toBeCloseTo(zOppose);
    }
  });

  it("termine le demi-bandeau à la cote extérieure et représente une colonne par un seul montant", () => {
    const axe = axeArcheParametrique("demi", 2.1, 3.6, 0.6, { anglesDroits: false });
    expect(axe).toHaveLength(4);
    expect(axe.at(-1)?.[0]).toBe(1.05);
    expect(axe.at(-1)?.[1]).toBeCloseTo(3.3);
    expect(axeArcheParametrique("demi", 0.8, 3.54, 0.8, { anglesDroits: false }))
      .toEqual([[0, 0], [0, 3.54]]);
  });

  it("prolonge le portique dans les tubes d'appui", () => {
    const axe = axeArcheParametrique("pieds", 4, 2.6, 0.45, { anglesDroits: false, longueurPiedsM: 1.4 });
    expect(axe[0]).toEqual([-1.775, 0.225]);
    expect(axe.at(-1)).toEqual([1.775, 0.225]);
  });
});
