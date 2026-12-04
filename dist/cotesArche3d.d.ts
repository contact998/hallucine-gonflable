type Dimensions = {
    largeurM: number;
    hauteurM: number;
    profondeurM: number;
    longueurPiedsM?: number;
    diametreHorizontalM?: number;
    montantDroite?: boolean;
};
type Textes = {
    largeur: string;
    hauteur: string;
    diametre: string;
    pieds?: string;
    diametreHorizontal?: string;
};
export declare function lignesCotesArche({ largeurM, hauteurM, profondeurM, longueurPiedsM, diametreHorizontalM, montantDroite }: Dimensions, { largeur, hauteur, diametre, pieds, diametreHorizontal }: Textes, face?: "avant" | "arriere"): {
    debut: import("three").Vector3;
    fin: import("three").Vector3;
    texte: string;
    deplacement: import("three").Vector3;
}[];
export {};
