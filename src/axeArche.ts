import type { GammeArche3D } from "./arche.js";
import { panCoupe } from "./archePlan.js";

type PointXZ = [number, number];

/** Axe du boudin, en mètres, centré en largeur et posé sur le sol. */
export function axeArcheParametrique(
  forme: GammeArche3D,
  l: number,
  h: number,
  d: number,
  { anglesDroits, longueurPiedsM }: { anglesDroits: boolean; longueurPiedsM?: number },
): PointXZ[] {
  const r = d / 2;
  const x = l / 2 - r;
  const sommet = h - r;
  if (forme === "ronde") {
    const segments = 48;
    return Array.from({ length: segments + 1 }, (_, i): PointXZ => {
      if (i === 0) return [-x, 0];
      if (i === segments) return [x, 0];
      if (i === segments / 2) return [0, sommet];
      const angle = Math.PI * i / segments;
      return [-x * Math.cos(angle), sommet * Math.sin(angle)];
    });
  }

  if (forme === "demi" && l < 1.5 * d) return [[0, 0], [0, h]];

  const bas = forme === "pieds" && longueurPiedsM != null ? r : 0;
  if (anglesDroits && (forme === "droite" || forme === "pieds")) {
    return [[-x, bas], [-x, sommet], [x, sommet], [x, bas]];
  }

  // Intersection du biseau médian avec les axes du montant et du bandeau.
  const retrait = panCoupe(forme, l, h, d) + r * (Math.SQRT2 - 1);
  const xBandeau = l / 2 - retrait;
  const zBiseau = h - retrait;
  const debut: PointXZ[] = [[-x, bas], [-x, zBiseau], [-xBandeau, sommet]];
  if (forme === "demi") return [...debut, [l / 2, sommet]];
  return [...debut, [xBandeau, sommet], [x, zBiseau], [x, bas]];
}
