import { ligneCote } from "./cotes3d.js";

type Dimensions = { largeurM: number; hauteurM: number; profondeurM: number; longueurPiedsM?: number; diametreHorizontalM?: number; montantDroite?: boolean };
type Textes = { largeur: string; hauteur: string; diametre: string; pieds?: string; diametreHorizontal?: string };

export function lignesCotesArche(
  { largeurM, hauteurM, profondeurM, longueurPiedsM, diametreHorizontalM, montantDroite }: Dimensions,
  { largeur, hauteur, diametre, pieds, diametreHorizontal }: Textes,
  face: "avant" | "arriere" = "avant",
) {
  const demi = largeurM / 2;
  const rayon = profondeurM / 2;
  const marge = Math.max(largeurM, hauteurM) * 0.065;
  const sens = face === "avant" ? 1 : -1;
  const coteMontant = diametreHorizontalM ? (montantDroite ? -1 : 1) : sens;
  const bord = -coteMontant * demi;
  const y = -sens * rayon;
  const centreBoudin = bord + coteMontant * rayon;
  const lignes = [
    ligneCote([-demi, y, hauteurM], [demi, y, hauteurM], largeur, [0, 0, marge]),
    ligneCote([bord, y, 0], [bord, y, hauteurM], hauteur, [-coteMontant * marge, 0, 0]),
    ligneCote([centreBoudin, -rayon, rayon], [centreBoudin, rayon, rayon], diametre, [-coteMontant * (marge + rayon), 0, 0]),
  ];
  if (longueurPiedsM && pieds) {
    const x = -bord - sens * rayon;
    lignes.push(ligneCote([x, -longueurPiedsM / 2, 0], [x, longueurPiedsM / 2, 0], pieds, [sens * (marge + rayon), 0, 0]));
  }
  if (diametreHorizontalM && diametreHorizontal) {
    const rayonBarre = diametreHorizontalM / 2;
    const z = hauteurM - rayonBarre;
    lignes.push(ligneCote([-bord, -rayonBarre, z], [-bord, rayonBarre, z], diametreHorizontal, [coteMontant * marge, 0, 0]));
  }
  return lignes;
}
