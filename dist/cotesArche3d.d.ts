type Dimensions = {
    largeurM: number;
    hauteurM: number;
    profondeurM: number;
    longueurPiedsM?: number;
};
type Textes = {
    largeur: string;
    hauteur: string;
    diametre: string;
    pieds?: string;
};
export declare function lignesCotesArche({ largeurM, hauteurM, profondeurM, longueurPiedsM }: Dimensions, { largeur, hauteur, diametre, pieds }: Textes, face?: "avant" | "arriere"): {
    debut: import("three").Vector3;
    fin: import("three").Vector3;
    texte: string;
    deplacement: import("three").Vector3;
}[];
export {};
