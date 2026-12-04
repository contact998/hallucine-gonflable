import { ligneCote } from "./cotes3d.js";

type Dimensions = { largeurM: number; hauteurM: number; profondeurM: number; longueurPiedsM?: number };
type Textes = { largeur: string; hauteur: string; diametre: string; pieds?: string };

export function lignesCotesArche(
  { largeurM, hauteurM, profondeurM, longueurPiedsM }: Dimensions,
  { largeur, hauteur, diametre, pieds }: Textes,
  face: "avant" | "arriere" = "avant",
) {
  const demi = largeurM / 2;
  const rayon = profondeurM / 2;
  const marge = Math.max(largeurM, hauteurM) * 0.065;
  const sens = face === "avant" ? 1 : -1;
  const bord = -sens * demi;
  const y = -sens * rayon;
  const centreBoudin = bord + sens * rayon;
  const lignes = [
    ligneCote([-demi, y, hauteurM], [demi, y, hauteurM], largeur, [0, 0, marge]),
    ligneCote([bord, y, 0], [bord, y, hauteurM], hauteur, [-sens * marge, 0, 0]),
    ligneCote([centreBoudin, -rayon, rayon], [centreBoudin, rayon, rayon], diametre, [-sens * (marge + rayon), 0, 0]),
  ];
  if (longueurPiedsM && pieds) {
    const x = -bord - sens * rayon;
    lignes.push(ligneCote([x, -longueurPiedsM / 2, 0], [x, longueurPiedsM / 2, 0], pieds, [sens * (marge + rayon), 0, 0]));
  }
  return lignes;
}
