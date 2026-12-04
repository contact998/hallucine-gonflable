/*
 * Le GLB de l'arche : le charger, le mesurer, lui donner sa taille.
 *
 * Plus simple que l'écran : aucune jupe à étirer par zone, aucune matière
 * nommée à trier — le modèle livré par Bayes est un tube nu, sans toile
 * imprimée dessus (contrairement à l'écran, la couleur ne se pose pas ici :
 * une arche gonflable se personnalise par IMPRESSION sur sa housse, hors
 * scope de cette scène tant qu'aucun habillage d'arche n'existe). Juste une
 * mise à l'échelle PAR AXE (`calerArche`), appliquée au groupe entier — jamais
 * aux sommets, puisque rien ici ne doit s'étirer différemment selon la
 * hauteur d'un point comme la jupe de l'écran.
 */
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { urlArche } from "./vue3d.js";
import { axeArcheParametrique } from "./axeArche.js";
import { GROUPE_FLANC, preparerFacesArche } from "./archeFaces.js";
import { calerArche, type CibleArche, type GammeArche3D, type MesuresArche } from "./arche.js";

const MM_EN_M = 0.001;

export interface ArcheCharge {
  /** Le groupe à poser dans la scène, à l'échelle brute du modèle (mm). */
  groupe: THREE.Group;
  mesures: MesuresArche;
}

export interface TailleArche {
  largeurM: number;
  hauteurM: number;
  profondeurM: number;
}

/**
 * Charge le modèle et le mesure sur sa boîte englobante — pas de matière à
 * trier, le fichier livré par Bayes est un tube nu.
 */
export async function chargerArcheGlb(loader: GLTFLoader, forme: GammeArche3D): Promise<ArcheCharge> {
  const gltf = await loader.loadAsync(urlArche(forme));
  /* L'export STEP livre le modèle TÊTE EN BAS (constaté en prod le
     16/09/2026, signalé par Daniel — « l'arche est renversée ») : le demi-tour
     se fait par ROTATION, jamais par une échelle négative, qui inverserait
     aussi le sens des normales et casserait le culling malgré le DoubleSide
     posé plus bas. Autour de X : la profondeur (Y) se retourne avec la
     hauteur (Z), la largeur (X) — symétrique — n'en souffre pas. */
  gltf.scene.rotation.x = Math.PI;
  const groupe = new THREE.Group();
  groupe.add(gltf.scene);
  groupe.traverse((o) => {
    const maille = o as THREE.Mesh;
    if (!maille.isMesh) return;
    /* Le fichier STEP ne porte AUCUNE matière (contrôlé sur l'export : 0
       matériau dans le glTF) — le chargeur pose alors son défaut, un métal
       gris (metalness 1) qui rend NOIR sans environnement à réfléchir : la
       scène du lounge n'en simule aucun, par choix (voir l'en-tête de
       MobilierViewer.tsx). Constaté en prod le 16/09/2026 — l'arche
       apparaissait comme une forme noire difforme. Un tissu mat blanc,
       comme la housse nue d'une tente, remplace ce métal fantôme. */
    maille.material = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.85, metalness: 0 });
    // Les deux faces : la CAO tourne certaines normales vers l'intérieur du
    // tube, sans quoi des pans entiers disparaissent selon l'angle de vue.
    maille.material.side = THREE.DoubleSide;
  });
  const boite = new THREE.Box3().setFromObject(groupe);
  const taille = boite.getSize(new THREE.Vector3());
  if (!(taille.x > 0) || !(taille.y > 0) || !(taille.z > 0)) {
    throw new Error("modèle d'arche sans géométrie mesurable");
  }
  /* Le fichier livré par Bayes porte son origine EN HAUT de l'arche (pieds à
     z ≈ −2,6 m, sommet à z ≈ 0) — mesuré sur le premier modèle (droite, 4 m,
     16/09/2026), pas une convention supposée. Sans ce recentrage, l'arche se
     pose la tête au sol et les pieds dessous : entièrement invisible, la
     scène ne montre rien et ne le dit pas (`Promise.allSettled` la compte
     comme réussie, elle EST chargée — juste hors champ). Centrée en X/Y,
     posée pieds au sol en Z : ce qui vaut pour l'arche droite doit valoir
     pour toute nouvelle forme livrée, quelle que soit SA convention à elle. */
  const centre = boite.getCenter(new THREE.Vector3());
  gltf.scene.position.x -= centre.x;
  gltf.scene.position.y -= centre.y;
  gltf.scene.position.z -= boite.min.z;
  return {
    groupe,
    mesures: { largeurMM: taille.x, profondeurMM: taille.y, hauteurMM: taille.z },
  };
}

/**
 * Donne sa taille à une arche déjà chargée : trois facteurs d'échelle, un par
 * axe — pas de sommets à réécrire, contrairement à la jupe de l'écran.
 */
export function poserTailleArche(e: ArcheCharge, cible: CibleArche): TailleArche {
  const calage = calerArche(e.mesures, cible);
  e.groupe.scale.set(MM_EN_M * calage.facteurX, MM_EN_M * calage.facteurY, MM_EN_M * calage.facteurZ);
  return { largeurM: cible.largeurM, hauteurM: cible.hauteurM, profondeurM: cible.profondeurM };
}

/** Portique aux cotes catalogue, en mètres. D'après la planche Bayes, le
 * diamètre des tubes au sol est pris égal au diamètre du boudin. */
export function creerArcheParametrique(
  forme: GammeArche3D,
  { largeurM: l, hauteurM: h, profondeurM: d }: CibleArche,
  materiaux: THREE.Material[],
  { anglesDroits, longueurPiedsM, diametreHorizontalM, montantDroite }: {
    anglesDroits: boolean; longueurPiedsM?: number; diametreHorizontalM?: number; montantDroite?: boolean;
  },
): THREE.Group {
  const colonne = forme === "demi" && l < 1.5 * d;
  if (![l, h, d].every((v) => Number.isFinite(v) && v > 0) || h <= d ||
      (forme !== "demi" && l <= 2 * d) ||
      (forme === "pieds" && (longueurPiedsM == null || !Number.isFinite(longueurPiedsM) || longueurPiedsM < d))) {
    throw new Error("cotes d'arche inutilisables");
  }

  const r = d / 2;
  const x = l / 2 - r;
  const demiArche = forme === "demi" && !colonne;
  const inverse = demiArche && montantDroite === true;
  const rayonHorizontal = demiArche && diametreHorizontalM !== undefined ? diametreHorizontalM / 2 : r;
  if (!Number.isFinite(rayonHorizontal) || rayonHorizontal <= 0 || rayonHorizontal > r) {
    throw new Error("diamètre horizontal d'arche inutilisable");
  }
  const axe = axeArcheParametrique(forme, l, h, d, { anglesDroits, longueurPiedsM, rayonHorizontal })
    .map(([largeur, hauteur]) => new THREE.Vector2(largeur, hauteur));

  const sections = 32;
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [i, centre] of axe.entries()) {
    const avant = axe[i - 1];
    const apres = axe[i + 1];
    const boutRond = forme === "ronde" && (!avant || !apres)
      ? new THREE.Vector2(0, avant ? -1 : 1)
      : null;
    const entrant = boutRond ?? (avant ? centre.clone().sub(avant).normalize() : apres!.clone().sub(centre).normalize());
    const sortant = boutRond ?? (apres ? apres.clone().sub(centre).normalize() : entrant);
    const normale = new THREE.Vector2(-entrant.y, entrant.x);
    const mediane = new THREE.Vector2(-entrant.y - sortant.y, entrant.x + sortant.x).normalize();
    const rayon = demiArche && i >= 2 ? rayonHorizontal : r;
    mediane.multiplyScalar(forme === "ronde" ? rayon : rayon / mediane.dot(normale));
    for (let j = 0; j < sections; j++) {
      const angle = j * 2 * Math.PI / sections;
      const cosinus = Math.cos(angle);
      positions.push(
        centre.x + mediane.x * cosinus * (colonne ? l / d : 1),
        rayon * Math.sin(angle),
        Math.max(0, centre.y + mediane.y * cosinus),
      );
      if (i > 0) {
        const a = (i - 1) * sections + j;
        const b = (i - 1) * sections + (j + 1) % sections;
        indices.push(a, b, a + sections, b, b + sections, a + sections);
      }
    }
  }

  // Ferme les deux extrémités, notamment quand le portique repose au sol.
  const dernier = (axe.length - 1) * sections;
  for (let j = 1; j < sections - 1; j++) {
    indices.push(0, j + 1, j, dernier, dernier + j, dernier + j + 1);
  }
  const contour = new THREE.BufferGeometry();
  contour.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (inverse) {
    contour.scale(-1, 1, 1);
    // La réflexion inverse l’ordre des sommets de chaque face.
    for (let i = 0; i < indices.length; i += 3) {
      [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    }
  }
  contour.setIndex(indices);
  contour.computeVertexNormals();
  const portique = new THREE.Mesh(contour, materiaux);
  preparerFacesArche(portique, { largeurMM: l, hauteurMM: h, profondeurMM: d });

  const groupe = new THREE.Group();
  groupe.add(portique);
  if (forme === "pieds" && longueurPiedsM != null) {
    const tube = new THREE.CapsuleGeometry(r, longueurPiedsM - d, 8, sections);
    for (const centre of [-x, x]) {
      const pied = new THREE.Mesh(tube, materiaux[GROUPE_FLANC]);
      pied.position.set(centre, 0, r);
      groupe.add(pied);
    }
  }
  return groupe;
}
