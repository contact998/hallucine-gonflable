import { type Object3D } from "three";
import type { MeubleCote } from "./implantationMobilier.js";
export type CotesMobilier = Pick<MeubleCote, "largeurCm" | "profondeurCm" | "hauteurCm">;
/** Le GLB a déjà son orientation produit et vit encore en millimètres.
 * Le calage dans ce repère précède la rotation de placement dans le lounge. */
export declare function calerMobilierAuCatalogue(corps: Object3D, cotes?: CotesMobilier): Object3D;
