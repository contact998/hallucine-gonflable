import type { GammeArche3D } from "./arche.js";
type PointXZ = [number, number];
/** Axe du boudin, en mètres, centré en largeur et posé sur le sol. */
export declare function axeArcheParametrique(forme: GammeArche3D, l: number, h: number, d: number, { anglesDroits, longueurPiedsM, rayonHorizontal }: {
    anglesDroits: boolean;
    longueurPiedsM?: number;
    rayonHorizontal?: number;
}): PointXZ[];
export {};
