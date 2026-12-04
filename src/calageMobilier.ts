import { Box3, Group, Vector3, type Object3D } from "three";
import type { MeubleCote } from "./implantationMobilier.js";

export type CotesMobilier = Pick<MeubleCote, "largeurCm" | "profondeurCm" | "hauteurCm">;

/** Le GLB a déjà son orientation produit et vit encore en millimètres.
 * Le calage dans ce repère précède la rotation de placement dans le lounge. */
export function calerMobilierAuCatalogue(corps: Object3D, cotes?: CotesMobilier): Object3D {
  if (!cotes) return corps;
  const cible = [cotes.largeurCm, cotes.profondeurCm, cotes.hauteurCm];
  if (!cible.every((v) => Number.isFinite(v) && v > 0)) return corps;

  const boite = new Box3().setFromObject(corps, true);
  const taille = boite.getSize(new Vector3());
  if (!(taille.x > 0 && taille.y > 0 && taille.z > 0)) return corps;
  const centre = boite.getCenter(new Vector3());
  const calage = new Group();
  calage.scale.set(cible[0] * 10 / taille.x, cible[1] * 10 / taille.y, cible[2] * 10 / taille.z);
  calage.position.set(-centre.x * calage.scale.x, -centre.y * calage.scale.y, -boite.min.z * calage.scale.z);
  calage.add(corps);
  return calage;
}
