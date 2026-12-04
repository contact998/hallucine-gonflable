import { describe, expect, it } from "vitest";
import { lignesCotesArche } from "./cotesArche3d.js";

const dimensions = { largeurM: 4, hauteurM: 2.6, profondeurM: 0.45 };
const textes = { largeur: "4 m", hauteur: "2,6 m", diametre: "45 cm" };

describe("cotes du modèle d’arche", () => {
  it("projette des segments de la longueur réelle sur les axes du modèle", () => {
    const lignes = lignesCotesArche(dimensions, textes);
    expect(lignes.map(({ debut, fin }) => fin.clone().sub(debut).toArray().map((n) => Math.round(n * 100) / 100))).toEqual([
      [4, 0, 0], [0, 0, 2.6], [0, 0.45, 0],
    ]);
    expect(lignes.map(({ texte }) => texte)).toEqual(["4 m", "2,6 m", "45 cm"]);
  });

  it("ajoute la longueur des pieds seulement quand elle est renseignée", () => {
    expect(lignesCotesArche({ ...dimensions, longueurPiedsM: 2 }, { ...textes, pieds: "2 m" }).at(-1))
      .toMatchObject({ debut: { y: -1 }, fin: { y: 1 }, texte: "2 m" });
    expect(lignesCotesArche(dimensions, { ...textes, pieds: "2 m" })).toHaveLength(3);
  });
});
