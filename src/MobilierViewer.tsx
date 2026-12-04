import { eclairerStudio, reculPourBoite, matiereTente } from "./renduStudio.js";
/*
 * Visualiseur 3D du lounge — plusieurs meubles gonflables dans un même sol.
 *
 * Le placement (OÙ poser chaque meuble) est déjà décidé ailleurs, par
 * `implanter()` (`@/lib/implantation`) : ce composant ne fait QUE le rendu
 * three.js d'une `Implantation` déjà calculée — il ne recalcule, ne tronque
 * ni ne filtre `implantation.meubles`. La prop reste le type `Implantation`
 * complet (jamais éclatée en `meubles`/`sol` séparés) : `nonPoses` reste donc
 * atteignable par l'appelant, qui l'a de toute façon déjà en main puisque
 * c'est lui qui a appelé `implanter()`.
 *
 * Conventions reprises TELLES QUELLES de `MobilierViewer3D.tsx` (chacune a
 * coûté une session de mise au point, voir son en-tête) :
 *  · éclairage ciel + soleil, SANS environnement simulé ni tone mapping ni
 *    ombre au sol (essais rejetés le 06/08 — teinte jaune-gris, tache
 *    d'ombre) — le sol rectangulaire ci-dessous est un MESH de repère
 *    d'échelle, pas la tache d'ombre rejetée ;
 *  · Z vertical (CAO) : `cam.up.set(0,0,1)` AVANT de créer OrbitControls ;
 *  · modèles en millimètres, mis à l'échelle 0,001 ;
 *  · cadrage sur la demi-diagonale de la boîte, butée verticale recalculée
 *    chaque image (regarder à hauteur d'homme oui, sous le sol jamais) ;
 *  · rotation de vitrine après 6 s de repos, interrompue au premier geste ;
 *  · montage différé par la page (three.js ne pèse que sur elle), jamais
 *    monté au prerender (pas de WebGL côté serveur).
 *
 * Ce qui change par rapport au viewer un-seul-produit :
 *  · un sol rectangulaire à l'échelle de `implantation.sol` ;
 *  · le cadrage embrasse toute la scène (sol + meubles), pas un objet isolé —
 *    c'est le MÊME algorithme de demi-diagonale, appliqué à la boîte englobante
 *    de `racine`, qui contient maintenant plusieurs objets plutôt qu'un seul ;
 *  · un GLB par modèle est chargé UNE fois (cache `cacheGLB`, ci-dessous — même
 *    principe que celui de `MobilierViewer3D.tsx`, dupliqué à dessein plutôt
 *    qu'importé : les deux viewers sont chargés en différé indépendamment, pas
 *    de bénéfice à partager l'instance du Map), puis CLONÉ pour chaque
 *    exemplaire posé. C'est ce qui garantit que trente exemplaires répartis
 *    sur six modèles ne déclenchent que six téléchargements : `chargerGLB`
 *    pose la promesse dans le cache de façon SYNCHRONE, avant tout `await` —
 *    deux appels concurrents pour le même slug (deux exemplaires du même
 *    canapé, chargés en parallèle) retombent donc sur la même promesse en
 *    cours, jamais sur un second `loadAsync`.
 *  · le clonage est un simple `Object3D.clone(true)` (transforms clonés,
 *    géométries/matériaux PARTAGÉS avec le gabarit en cache) — suffisant pour
 *    du mobilier gonflable statique, sans squelette. Les ressources GPU
 *    partagées ne sont donc JAMAIS libérées au démontage du composant (seuls
 *    le renderer et les contrôles le sont) : les disposer casserait le
 *    gabarit encore référencé par le cache module, pour le prochain montage.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OutilsVue, type LibellesOutils } from "./OutilsVue.js";
import { lignesEncombrement, useCotes3d } from "./cotes3d.js";
import { calerMobilierAuCatalogue, type CotesMobilier } from "./calageMobilier.js";
import { VUES, poseVue, dureeTransition, TransitionVue, type Vue } from "./vuesCamera.js";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { chargeurGLB } from "./chargeurGlb.js";
import type { Implantation, MeublePose, Personne, ModeleSilhouette } from "./implantationMobilier.js";
import { coureursArche } from "./implantationMobilier.js";
import { LACET_MEUBLE } from "./implantationMobilier.js";
/** L'abri au-dessus du lounge, décrit par l'application : le paquet sait le
 *  dessiner, pas le tarifer. `config` = la composition reçue du configurateur
 *  tente — présente, l'abri se dessine construit ; absente, il reste nu.
 *  `nb` = tentes IDENTIQUES reliées en rangée (dérivée par `rangeeAbri`, la
 *  même que le viewer tente) ; absent ou 1 = la tente seule. */
export interface Abri {
  modele: string;
  taille: string;
  config?: CompositionAbri | null;
  nb?: number;
  /** L'image du client sur TOUTE la tente — enroulée autour de l'ensemble
   *  (toit, parois, auvents), jamais sur les meubles. Même mécanique que la
   *  portée « tente » du viewer tente. Absente : la toile sort d'usine. */
  visuel?: VisuelPose | null;
  /** La teinte de la toile — une clé de `TEINTES`, la même palette que le
   *  viewer tente. Elle peint tout ce qui s'imprime (les vitres restent des
   *  vitres) et sert de FOND sous le visuel du client, comme la teinte d'une
   *  zone chez la tente. Absente ou nue : la toile sort d'usine. */
  teinte?: string | null;
}
import { habillageMobilier as habillage, HABILLAGE_MOBILIER_DEFAUT as HABILLAGE_DEFAUT } from "./mobilier.js";
import { composerPan } from "./visuel.js";
import { chargerImage } from "./visuel.js";
import { cleVisuelPose, type VisuelPose } from "./pose.js";
import { chargerEcranGlb, poserTaille, type EcranCharge } from "./ecranGlb.js";
import type { GammeEcran3D } from "./ecran.js";
import { chargerArcheGlb, poserTailleArche, type ArcheCharge } from "./archeGlb.js";
import type { GammeArche3D } from "./arche.js";
import { urlPiece, echelle, piecesAbri, rangeeAbri, axeRangee, decalageVoisin, porteVitre, pieceImprimable, urlMeuble, urlPersonne, FOND_SCENE, type CompositionAbri } from "./vue3d.js";
import { modele as modeleTente } from "./composition.js";
import { prochainAzimut, viser, viseeNeuve } from "./viseeCote.js";
import { TEINTE_NUE, hexDeTeinte } from "./couleurs.js";
import { marquerVitre, estVitre } from "./vitre.js";
import { enroulerAutourDeLaTente } from "./enrouler.js";
import { ratioGabarit, centreDuTissu, QUART_DE_TOUR, orienter } from "./gabarit.js";
import { creerRendu, libererRendu, SansWebgl, LABEL_SANS_WEBGL } from "./SansWebgl.js";

const MM_EN_M = 0.001;
const RAD = Math.PI / 180;

/* Cache module : survit aux montages/démontages du composant. La clé est
   l'URL, jamais un nom de pièce — le « roof » du Spider n'est pas celui de la X,
   et une clé par nom servirait le premier chargé aux deux. C'est le raisonnement
   du module tente, repris tel quel. Une entrée par fichier, jamais par
   exemplaire posé : voir l'en-tête pour la preuve qu'un seul `loadAsync` part
   par fichier, quel que soit le nombre de poses. */
const cacheGLB = new Map<string, Promise<THREE.Group>>();

/**
 * Un matériau par teinte, gardé pour la session — même doctrine que les
 * gabarits. Cloner à chaque recomposition fuirait sur le GPU : le visiteur
 * change de couleur des dizaines de fois en composant, et rien ne dispose ces
 * clones. Neuf teintes bornent le cache une fois pour toutes.
 */
const cacheMateriau = new Map<string, THREE.MeshStandardMaterial>();

/**
 * Un matériau par visuel déposé. Contrairement aux teintes — neuf, bornées —
 * un visuel est unique et lourd : on garde le DERNIER par meuble et on dispose
 * le précédent, sinon chaque essai du client laisse une texture sur le GPU.
 */
const cacheVisuel = new Map<string, { cle: string; mat: THREE.MeshStandardMaterial }>();

/**
 * La housse imprimée, composée comme un pan de tente.
 *
 * `composerPan` dessine le visuel sur un canevas AUX PROPORTIONS de la surface,
 * selon le mode choisi — remplir, une seule fois, mosaïque. C'est la même
 * fonction que les toiles de tente : une housse et une toile posent le même
 * problème, et le décrire par un dessin plutôt que par des coordonnées de
 * texture est ce qui rend la mosaïque et le logo centré honnêtes.
 *
 * Ratio 1 : l'atlas UV d'un meuble est carré, contrairement à un pan de toit.
 */
function materiauVisuel(slug: string, pose: VisuelPose): THREE.MeshStandardMaterial {
  /* La clé sur l'URL COMPLÈTE, comme le viewer tente : deux data-URL du même
     nombre d'octets sont deux images différentes. Sur la longueur, le client
     changeait de visuel et gardait l'ancien sur la housse. */
  const cle = cleVisuelPose(pose);
  const deja = cacheVisuel.get(slug);
  if (deja?.cle === cle) return deja.mat;
  if (deja) { deja.mat.map?.dispose(); deja.mat.dispose(); }
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  /* Le dessin demande l'image chargée : on pose le matériau tout de suite et la
     texture arrive derrière. Une image illisible laisse une housse blanche —
     jamais une scène cassée. */
  chargerImage(pose.url)
    .then((img) => {
      const tex = new THREE.CanvasTexture(composerPan(img, pose, 1, "#ffffff"));
      tex.colorSpace = THREE.SRGBColorSpace;
      mat.map = tex;
      mat.needsUpdate = true;
    })
    .catch(() => { /* housse blanche */ });
  cacheVisuel.set(slug, { cle, mat });
  return mat;
}
function materiauTeinte(gabarit: THREE.Group, cle: string): THREE.MeshStandardMaterial | null {
  const h = habillage(cle);
  if (h.cle === HABILLAGE_DEFAUT) return null; // la teinte nue EST celle du fichier
  const deja = cacheMateriau.get(h.cle);
  if (deja) return deja;
  /* On part du matériau du meuble pour hériter de son rendu (rugosité, absence
     de métal) : seule la couleur change, jamais l'aspect de la housse. */
  let source: THREE.MeshStandardMaterial | undefined;
  gabarit.traverse((o) => {
    if (!source && o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) source = o.material;
  });
  const m = (source ? source.clone() : new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }));
  /* `hex` est null pour « mon visuel » : on ne connaît pas la maquette, la
     toile nue fait le fond en attendant qu'elle arrive. */
  m.color = new THREE.Color(h.hex ?? hexDeTeinte(TEINTE_NUE));
  cacheMateriau.set(h.cle, m);
  return m;
}
function chargerGLB(loader: GLTFLoader, url: string): Promise<THREE.Group> {
  let p = cacheGLB.get(url);
  if (!p) {
    p = loader.loadAsync(url).then((g) => g.scene);
    /* Un échec RETIRE l'entrée : sans ça une coupure passagère — une 4G qui
       tombe pendant le chargement — empoisonnerait ce modèle pour toute la
       session, et seul un rechargement de page en sortirait. La pose se fait
       AVANT le catch pour que deux appels du même tick partagent la promesse :
       c'est la garantie « un téléchargement par modèle » et elle ne bouge pas. */
    cacheGLB.set(url, p);
    p.catch(() => cacheGLB.delete(url));
  }
  return p;
}

/**
 * L'abri, tel que `piecesAbri` le décrit : le socle toujours (toit, pieds,
 * cache-zip), et — quand la composition voyage avec l'abri — les parois,
 * demi-murs et auvents que le client a construits, tournés par la MÊME formule
 * que le viewer tente (décision du 23/08/2026 : le réalisme du lounge, c'est la
 * fidélité au produit construit, pas un décor).
 *
 * Une tente fermée cacherait le lounge : chaque pièce de côté est donc montée
 * dans son propre sous-groupe, marqué de son azimut (`azimutAbri`) et de ses
 * matières (`matsAbri`) — la boucle de rendu efface en douceur la paroi qui se
 * trouve entre la caméra et les meubles, et la repose dès qu'on tourne.
 *
 * Même convention d'unités que le mobilier : les pièces sont en millimètres, et
 * l'échelle vaut 0,001 × `echelle(modèle, taille)` — c'est exactement ce que
 * fait le viewer tente, et s'en écarter ferait diverger deux vues de la même
 * tente, ce que le module partagé existe pour empêcher.
 */
/**
 * Combien de pièces d'abri ont manqué leur chargement, toutes tentes de la
 * rangée confondues. Comptées pour la bannière d'échecs déjà en place : une
 * paroi tombée (coupure réseau sur `side_wall`) laisse la tente BÉANTE, et le
 * client la prend pour SA composition — « j'avais pourtant fermé ce côté ». Les
 * meubles comptent déjà leurs manques ; l'abri était le seul objet dont
 * l'amputation partielle restait muette. L'échec TOTAL, lui, reste assumé.
 */
export function echecsAbri<T>(charges: readonly (T | null)[][]): number {
  return charges.flat().filter((c) => c === null).length;
}

async function construireAbri(loader: GLTFLoader, a: Abri): Promise<{ groupe: THREE.Group | null; echecs: number }> {
  try {
    const m = modeleTente(a.modele);
    /* La RANGÉE : n tentes identiques, dérivées par `rangeeAbri` — la même
       dérivation que le viewer tente et le chiffrage du CRM. Une seule tente
       passe par le même chemin, avec une liste d'un élément. */
    const n = Math.max(1, Math.floor(a.nb ?? 1));
    const tentes = rangeeAbri(m, a.config, n);
    const charges = await Promise.all(
      tentes.map((t) =>
        Promise.all(
          piecesAbri(m, t).map((piece) =>
            chargerGLB(loader, urlPiece(m, piece.nom))
              .then((g) => ({ piece, corps: g.clone(true) }))
              .catch(() => null),
          ),
        ),
      ),
    );
    /* Les pièces manquées, comptées AVANT qu'on jette les nulls : elles nourrissent
       la bannière d'échecs (voir `echecsAbri`). */
    const echecs = echecsAbri(charges);
    /* Le pas entre deux tentes : la largeur du toit dans la direction de
       l'axe, mesurée sur la pièce chargée AVANT toute échelle — millimètres du
       modèle de base, l'unité de `decalageVoisin`, exactement la recette du
       viewer tente. Sans toit chargé, pas de décalage : les socles se
       superposent, mais la scène reste debout. */
    let pas = { x: 0, y: 0 };
    if (tentes.length > 1) {
      const toit = charges.flat().find((c) => c?.piece.nom === "roof");
      const axe = axeRangee(m, a.config);
      if (toit && axe) {
        const t = new THREE.Box3().setFromObject(toit.corps).getSize(new THREE.Vector3());
        pas = decalageVoisin(m, axe, { x: t.x, y: t.y });
      }
    }
    const groupe = new THREE.Group();
    /* Le traitement que le viewer tente applique à CHAQUE pièce :
        · `DoubleSide` — le fichier CAO livre des normales tournées vers
          l'intérieur sur certaines parois, et tout l'intérêt de cette vue est
          de regarder SOUS l'abri ;
        · la TEINTE de l'abri — celle que l'application a choisie, la toile
          d'usine sinon (le code de configuration TENTE ne porte pas les
          couleurs ; celui du lounge, si — c'est lui qui remplit `teinte`) ;
        · les VITRES gardent leur matière : peintes, une fenêtre devient un
          mur — `marquerVitre` est la même heuristique que là-bas. */
    const toile = new THREE.Color(hexDeTeinte(a.teinte ?? TEINTE_NUE));
    charges.forEach((pieces, i) => {
    /* La rangée reste CENTRÉE sur le sol du lounge, comme la tente seule :
       le sol fait n·L × P, la tente i se pose à (i − (n−1)/2) pas du centre. */
    const ci = i - (charges.length - 1) / 2;
    for (const charge of pieces) {
      if (!charge) continue;
      const { piece, corps } = charge;
      if (porteVitre(piece.nom)) marquerVitre(corps);
      const mats: THREE.Material[] = [];
      corps.traverse((o) => {
        const mail = o as THREE.Mesh;
        const mat = mail.material as THREE.MeshStandardMaterial | undefined;
        if (!mat) return;
        /* Avec un visuel, chaque pièce reçoit SES coordonnées d'enroulement —
           or `clone(true)` partage les géométries avec le cache : deux parois
           identiques n'en ont qu'une, et la seconde écraserait les UV de la
           première. On sépare donc la géométrie, seulement quand il le faut. */
        if (a.visuel && mail.isMesh) mail.geometry = mail.geometry.clone();
        mail.material = estVitre(mail) ? mat.clone() : matiereTente(mat, piece.nom === "LEG");
        const m2 = mail.material as THREE.MeshStandardMaterial;
        m2.side = THREE.DoubleSide;
        if (!estVitre(mail)) m2.color = toile;
        if (piece.azimut != null) {
          /* Prête pour l'effacement : transparente d'office (le basculer en
             cours de route recompilerait la matière), et son opacité PROPRE
             mémorisée — une vitre PVC n'est pas opaque au départ, l'effacement
             doit la moduler, pas l'écraser. */
          m2.transparent = true;
          m2.userData.opBase = m2.opacity;
          mats.push(m2);
        }
      });
      const sous = new THREE.Group();
      sous.rotation.z = piece.angle * RAD;
      /* L'offset vit sur le SOUS-GROUPE, un par pièce : la structure reste
         PLATE, et la boucle de rendu qui efface la paroi devant la caméra
         continue de lire `groupe.children` sans rien savoir de la rangée. */
      sous.position.set(pas.x * ci, pas.y * ci, 0);
      sous.userData.azimutAbri = piece.azimut;
      sous.userData.matsAbri = mats;
      /* La structure (pieds…) n'a pas de coordonnées d'impression : le visuel
         du client ne se pose que sur les pièces que l'atelier sait imprimer.
         Le NOM de la pièce voyage avec : la pose par gabarit en a besoin — un
         quart de toit ne se déplie pas comme une paroi. */
      sous.userData.imprimableAbri = pieceImprimable(m, piece.nom);
      sous.userData.nomPieceAbri = piece.nom;
      sous.add(corps);
      groupe.add(sous);
    }
    });
    /* Un abri entièrement absent doit lui aussi être signalé. */
    if (!groupe.children.length) return { groupe: null, echecs: Math.max(1, echecs) };
    groupe.scale.setScalar(MM_EN_M * echelle(m, a.taille));
    if (a.visuel) await habillerAbri(groupe, a.visuel, hexDeTeinte(a.teinte ?? TEINTE_NUE));
    return { groupe, echecs };
  } catch {
    /* Modèle ou taille inconnus du module partagé : pas d'abri dessiné, et le
       lounge reste visible. Le devis, lui, ne dépend pas de cette fonction. */
    return { groupe: null, echecs: 1 };
  }
}

/**
 * L'image du client sur TOUTE la tente : l'enroulement du viewer tente
 * (portée « tente »), appliqué à l'abri du lounge — l'image fait le tour de
 * l'ensemble (rangée comprise) et chaque pièce n'en montre que sa part, ce qui
 * raccorde une paroi au toit. Les vitres restent des vitres.
 *
 * Le repère est celui du groupe, centré par construction : les UV posés ici
 * survivent aux déplacements que la scène fera ensuite.
 */
async function habillerAbri(groupe: THREE.Group, pose: VisuelPose, fond: string): Promise<void> {
  try {
    const image = await chargerImage(pose.url);
    /* La PORTÉE commande, comme sur le configurateur tente — c'est la barre de
       réglage qui la choisit, plus une règle cachée ici :
        · « tente » : une seule image ENROULÉE autour de l'ensemble. Elle
          raccorde parois et toit, au prix d'un sommet étiré (le pôle sur un
          planisphère) — un petit motif y devient illisible.
        · « pan » (le défaut) : chaque pièce reçoit son dessin sur SON gabarit
          d'impression, celui que l'atelier déplie. Rien n'est étiré, le motif
          reste net aussi petit qu'on le demande. */
    if (pose.portee === "tente") {
      groupe.updateMatrixWorld(true);
      const boite = new THREE.Box3().setFromObject(groupe);
      const dim = boite.getSize(new THREE.Vector3());
      const hauteur = boite.max.z;
      if (hauteur <= 0) return;
      enroulerAutourDeLaTente(groupe, hauteur);
      /* Proportions du développé : le tour sur la hauteur — mesuré, pas deviné. */
      const ratio = (Math.PI * Math.max(dim.x, dim.y)) / hauteur;
      const tex = new THREE.CanvasTexture(composerPan(image, pose, ratio, fond));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.flipY = false;
      tex.channel = 1;
      tex.needsUpdate = true;
      poserSurAbri(groupe, () => tex, "uv1");
      return;
    }

    /* Par gabarit : un canevas par PIÈCE, aux proportions de son dépliage et
       centré sur son tissu — le même calcul que le viewer tente, partagé dans
       `gabarit.ts`. Mis en cache par (pièce · réglage) : une rangée de dix
       tentes ne compose pas dix fois le même toit. */
    const parPiece = new Map<string, THREE.CanvasTexture>();
    poserSurAbri(groupe, (maille, nom) => {
      const geo = maille.geometry;
      const donnees = geo.userData as { ratioGabarit?: number; centreTissu?: { x: number; y: number } };
      donnees.ratioGabarit ??= ratioGabarit(geo);
      donnees.centreTissu ??= centreDuTissu(geo);
      const quarts = QUART_DE_TOUR[nom] ?? 0;
      /* Le visuel se pose au barycentre du tissu — mais le canevas est lu à
         travers le miroir (et le demi-tour du toit). On vise donc le point qui,
         une fois retourné, tombe là où il faut. */
      const cible = quarts % 4 === 2
        ? { x: donnees.centreTissu.x, y: 1 - donnees.centreTissu.y }
        : { x: 1 - donnees.centreTissu.x, y: donnees.centreTissu.y };
      const cle = `${nom}|${pose.mode}|${pose.taille}|${donnees.ratioGabarit.toFixed(3)}`;
      let tex = parPiece.get(cle);
      if (!tex) {
        tex = new THREE.CanvasTexture(composerPan(image, pose, donnees.ratioGabarit, fond, cible));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false; // glTF : origine UV en haut à gauche
        orienter(tex, quarts);
        parPiece.set(cle, tex);
      }
      return tex;
    }, "uv");
  } catch (err) {
    /* La tente reste unie plutôt que d'arrêter la scène — mais on le DIT. */
    console.warn("[lounge] visuel non posé sur la tente", err);
  }
}

/** Applique une texture à chaque toile imprimable de l'abri — les vitres et la
 *  quincaillerie sans coordonnées restent ce qu'elles sont. `canal` dit quelle
 *  grille lire : les gabarits du fournisseur (`uv`) ou celle qu'on a posée
 *  nous-mêmes en enroulant (`uv1`). */
function poserSurAbri(
  groupe: THREE.Group,
  texturePour: (maille: THREE.Mesh, nom: string) => THREE.Texture,
  canal: "uv" | "uv1",
): void {
  for (const sous of groupe.children) {
    if (!sous.userData.imprimableAbri) continue;
    const nom = (sous.userData.nomPieceAbri as string | undefined) ?? "";
    sous.traverse((o) => {
      const maille = o as THREE.Mesh;
      if (!maille.isMesh || estVitre(maille)) return;
      if (!maille.geometry.getAttribute(canal)) return;
      const mat = maille.material as THREE.MeshStandardMaterial;
      if (!mat?.color) return;
      mat.map = texturePour(maille, nom);
      mat.map.channel = canal === "uv1" ? 1 : 0;
      /* La teinte vit dans le canevas, comme fond — la laisser sur la matière
         voilerait l'image de blanc cassé. */
      mat.color.setRGB(1, 1, 1);
      mat.needsUpdate = true;
    });
  }
}

/**
 * Une silhouette d'échelle — un corps, une tête, rien de plus.
 *
 * C'est la convention du rendu d'architecte, et elle est ici pour la même
 * raison : sans personne dans la scène, le client ne sait pas si un canapé fait
 * un mètre ou trois. On donne la MESURE, on ne raconte pas une fête — d'où
 * l'absence de visage, de bras et de couleur. Une silhouette trop détaillée
 * détournerait le regard du produit qu'on vend.
 *
 * Les cotes sont celles d'un adulte moyen : 1,70 m debout, assis l'assise à
 * 0,42 m et le sommet du crâne vers 1,25 m.
 *
 * Le gris uni était rendu par un matériau posé ici ; il n'y en a plus besoin
 * depuis que les silhouettes sont des GLB qui portent le leur.
 */

/**
 * Une silhouette — un modèle CC0 de Quaternius, chargé et cloné comme un meuble.
 *
 * Ce sont des personnages POSÉS, pas animés : ils donnent l'échelle et la vie
 * d'une scène sans coûter une animation. La licence (domaine public) est copiée
 * dans `licences/silhouettes-quaternius.txt`, ici — les modèles sont partagés,
 * leur licence doit l'être aussi. Crédit demandé par l'auteur :
 * « Background characters by Quaternius ».
 *
 * Les fichiers sont en Y-vertical, cette scène est en Z-vertical (convention
 * CAO reprise du viewer tente) : on les couche d'un quart de tour, comme les
 * capsules de la version précédente. L'échelle et le choix du modèle viennent
 * du module pur, où ils sont testés.
 */

function poserSilhouette(gabarit: THREE.Group, p: Personne, m: ModeleSilhouette): THREE.Group {
  const g = new THREE.Group();
  const corps = gabarit.clone(true);
  /* UNE SEULE rotation sur le modèle : le basculement Y-vertical → Z-vertical.
     Le demi-tour, lui, se fait sur le GROUPE, autour de la verticale de la
     scène — et surtout pas sur le modèle. Posé ici en `rotation.y`, il pivotait
     autour d'un axe qui, une fois le modèle couché, n'est plus la verticale
     mais une horizontale : les gens se retrouvaient assis de travers, jambes
     par-dessus l'accoudoir. */
  corps.rotation.x = Math.PI / 2;
  corps.scale.setScalar(m.echelle);
  /* Fesses sur le coussin, semelles jamais sous le sol : tout est calculé
     dans le module pur, depuis les points de contact mesurés des GLB. */
  corps.position.z = p.elevationM;
  g.add(corps);
  g.position.set(p.x, p.z, 0);
  /* Après le basculement Y→Z, l'avant du fichier (+Z, les orteils) pointe déjà
     vers −y monde — la direction « rotation 0 » de la scène. Aucun demi-tour à
     ajouter : `p.rotation` EST la direction du regard. L'ancien +π retournait
     chaque assis autour de ses talons — corps entier devant le canapé, dos au
     vide — et les debout des tables ne tenaient que par un second flip inverse
     dans `personnes()`. Les deux sont morts ensemble. */
  g.rotation.z = p.rotation;
  return g;
}

/** Sol de repère : un rectangle plat, `implantation.sol` fait foi sur la taille. */
function disposerSol(mesh: THREE.Object3D | null) {
  if (!(mesh instanceof THREE.Mesh)) return;
  mesh.geometry.dispose();
  (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => m.dispose());
}

/* Le sol est le SEUL objet de la scène que personne ne partage : les meubles
   sont des clones dont la géométrie appartient au gabarit gardé en cache, lui
   volontairement immortel. Une recomposition qui remplacerait le sol sans le
   disposer laisserait donc une géométrie et un matériau orphelins sur le GPU —
   à chaque meuble ajouté ou retiré, pendant toute une session d'édition. */
function construireSol(sol: Implantation["sol"]): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(sol.largeurM, sol.profondeurM);
  const mat = new THREE.MeshStandardMaterial({ color: 0xe3e8ec, roughness: 0.95, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  // Sous le niveau des meubles (posés à z=0) : évite le z-fighting à leur base.
  mesh.position.z = -0.002;
  return mesh;
}

/** L'écran du cinéma, décrit par l'application : le paquet sait le dessiner et
 *  le dimensionner, pas le tarifer. Les deux cotes sortent du catalogue CRM
 *  (`CatalogueSpecs`), jamais d'un nombre écrit dans une page. Gamme ÉTANCHE
 *  seulement — c'est la seule que Bayes a modélisée. */
export interface EcranLounge {
  /** Quel modèle poser. Se lit sur le slug du catalogue (`gammeEcran3D`). */
  gamme: GammeEcran3D;
  /** Largeur de la toile de projection, en mètres — le « 6 m » du catalogue. */
  toileLargeurM: number;
  /** Hauteur de la base de l'image. Absente : la géométrie du fournisseur est
   *  laissée telle quelle, sans jupe retouchée. */
  baseImageM?: number | null;
}

/** L'arche gonflable à l'entrée du lounge, ou rien. Une forme qu'aucun modèle
 *  ne sait dessiner encore laisse la scène SANS arche plutôt qu'avec un
 *  dessin faux. */
export interface ArcheLounge {
  /** Quelle forme poser (`droite`, `ronde`, …) — celle du catalogue CRM. */
  forme: GammeArche3D;
  /** Les trois cotes du catalogue, en mètres — `ArcheItem.largeurCm/hauteurCm/profondeurCm`. */
  largeurM: number;
  hauteurM: number;
  profondeurM: number;
}

/* L'écran se pose AU NORD du sol (y négatif), face aux assises : c'est le
   repère du moteur d'implantation, où `rotation: 0` veut dire « face à
   l'écran ». Il se tient EN DEHORS du rectangle de sol — un écran n'est pas un
   meuble, il ne mange pas la place des canapés.

   LE RECUL VAUT UNE LARGEUR DE TOILE, au minimum trois mètres. C'était 0,4
   largeur : un 10 m tombait à quatre mètres du premier rang, où personne ne
   peut regarder un film — il faut lever la tête et on ne voit pas les bords.
   La règle de projection dit la première rangée à une largeur d'écran au
   moins ; c'est celle-ci, et elle se voit dans la scène. */
const RECUL_ECRAN_M = 3;
/* Beaucoup plus petit que celui de l'écran : l'arche est un cadre fin (quelques
   dizaines de centimètres de profondeur), pas un plan qui a besoin de recul
   pour se regarder — juste assez pour qu'on marche À TRAVERS, pas dedans. */
const RECUL_ARCHE_M = 0.5;

type Props = {
  implantation: Implantation;
  /** Dimensions renseignées par la fiche catalogue, indexées par slug. */
  catalogue?: Readonly<Record<string, CotesMobilier>>;
  /** Les fiches produit cadrent le meuble seul, sans surface de sol. */
  afficherSol?: boolean;
  /** Fait tourner la scène doucement à l'ouverture ; le premier geste l'arrête. */
  rotationAuto?: boolean;
  labelChargement?: string;
  /** Message quand des modèles n'ont pas pu être chargés — reçoit leur nombre. */
  labelEchec?: (n: number) => string;
  /** Affiché à la place de la scène quand le navigateur refuse WebGL. */
  labelSansWebgl?: string;
  /** Reçoit la fonction de capture (JPEG data-URL) — jointe à la demande de devis. */
  captureRef?: React.MutableRefObject<(() => string | null) | null>;
  /** L'abri au-dessus du lounge — construit si `config` voyage avec lui, nu
      sinon, en rangée de `nb` tentes reliées. La paroi entre la caméra et les
      meubles s'efface en douceur : on voit la tente construite ET le lounge. */
  abri?: Abri | null;
  /** Teinte choisie par meuble (slug → clé d'habillage). Absent = teinte nue. */
  habillages?: Record<string, string>;
  /** Visuel déposé par le client (slug → pose). Posé sur la housse, avec son
      mode — la MÊME mécanique que les toiles de tente. */
  visuels?: Record<string, VisuelPose>;
  /** Les mots des outils de vue (agrandir, imprimer). Le site les traduit en
   *  six langues, le CRM n'en parle qu'une — d'où des mots injectés, pas écrits
   *  ici. Absents : le français par défaut. */
  libellesOutils?: LibellesOutils;
  /** Le nom du fichier que télécharge le bouton image. */
  nomFichierImage?: string;
  /** Le côté de l'abri à présenter de face — celui qu'on vient de cliquer sur
   *  le plan de visée. La scène pivote jusqu'à lui, exactement comme le
   *  visualiseur de tente : c'est la MÊME mécanique (`viseeCote`), pas une
   *  seconde. Absent : la caméra reste où on l'a laissée. */
  coteActif?: string | null;
  /** L'écran de projection devant les assises, ou rien. Une taille qui sort de
   *  ce que la géométrie sait rendre laisse la scène SANS écran plutôt qu'avec
   *  un dessin faux — le lounge ne s'en trouve pas amputé. */
  ecran?: EcranLounge | null;
  /** L'arche gonflable à l'entrée, ou rien. Une forme que la géométrie ne sait
   *  pas dessiner laisse la scène SANS arche plutôt qu'avec un dessin faux. */
  arche?: ArcheLounge | null;
  /** Effacer la paroi entre la caméra et les meubles quand on tourne (défaut,
   *  le comportement historique). `false` : les parois restent pleines quel que
   *  soit l'angle — demandé par Daniel le 23/08/2026 pour les scènes prêtes du
   *  site, où la tente doit se montrer telle qu'elle sera construite. */
  effacerParois?: boolean;
};

export default function MobilierViewer({ implantation, catalogue, afficherSol = true, labelChargement, labelEchec = (n: number) => `${n} élément(s) de la scène n’ont pas pu être chargés.`, labelSansWebgl = LABEL_SANS_WEBGL, captureRef, abri, coteActif, ecran, arche, habillages, visuels, libellesOutils, nomFichierImage, effacerParois, rotationAuto }: Props) {
  const hote = useRef<HTMLDivElement>(null);
  const { canevas, disponibles, changerLignes, projeter } = useCotes3d();
  /* Lu par la boucle de rendu, montée une seule fois : un ref, pas une
     dépendance d'effet — changer d'avis ne remonte pas la scène. */
  const effacerParoisRef = useRef(true);
  effacerParoisRef.current = effacerParois ?? true;
  /* La visée en cours, lue par la boucle de rendu — un ref, comme le reste :
     changer de côté ne remonte pas la scène. */
  const visee = useRef(viseeNeuve());
  /* Même mécanique : lue par le cadrage, montée une seule fois. */
  const elevationRef = useRef(0.4);
  elevationRef.current = ecran ? 0.78 : 0.4;
  /* La capture, gardée par le composant : les outils de vue impriment la
     MÊME image que celle jointe au devis. */
  const captureInterne = useRef<((format?: "image/jpeg" | "image/png") => string | null) | null>(null);
  /* Les vues toutes prêtes — même mécanique que la tente et l'écran. La FACE
     du lounge : depuis les assises vers l'écran quand il y en a un (c'est ce
     qu'on vient voir), sinon depuis le nord, là où la tente s'ouvre. */
  const transition = useRef(new TransitionVue());
  const vueFixee = useRef<Vue | null>(null);
  const allerVue = useRef<(vue: Vue, anime: boolean) => void>(() => {});
  const avecEcran = useRef(false);
  avecEcran.current = !!ecran;
  const [pret, setPret] = useState(false);
  /* Modèles qui n'ont pas pu être chargés — annoncés, jamais tus. */
  const [echecs, setEchecs] = useState(0);
  const [sansWebgl, setSansWebgl] = useState(false);
  /* Posés par l'effet de mise en place, consommés par l'effet de composition. */
  /* L'écran n'oriente la caméra qu'à son ARRIVÉE : changer sa taille ensuite
     ne doit pas ramener de force le visiteur à l'angle par défaut. */
  const ecranOriente = useRef(false);
  /* Même règle que l'écran : l'arche n'oriente la caméra qu'à son ARRIVÉE. */
  const archeOriente = useRef(false);
  const outils = useRef<{
    loader: GLTFLoader;
    racine: THREE.Group;
    cadrer: (azimut?: number) => void;
    reveiller: () => void;
    regarderDepuisLesAssises: () => void;
    regarderVersLArche: () => void;
  } | null>(null);
  const generation = useRef(0);

  /* ── Mise en place : une seule fois ─────────────────────────────────── */
  useEffect(() => {
    const el = hote.current;
    if (!el) return;

    const sc = new THREE.Scene();

    // Champ un peu plus large et clipping plus lointain que le viewer un
    // seul produit : une scène de plusieurs mètres de sol, pas un objet de
    // quelques dizaines de centimètres.
    const cam = new THREE.PerspectiveCamera(38, 1, 0.02, 300);
    cam.up.set(0, 0, 1); // Z vertical AVANT l'orbite, sinon tout est couché
    cam.position.set(3, -4, 2.2);

    const rendu = creerRendu({ antialias: true, alpha: true });
    if (!rendu) { setSansWebgl(true); return; }
    rendu.setPixelRatio(Math.min(devicePixelRatio, 2));
    rendu.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(rendu.domElement);
    rendu.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:none";

    eclairerStudio(sc);

    const orbite = new OrbitControls(cam, rendu.domElement);
    orbite.enableDamping = true;
    // Rotation lente à l'ouverture, arrêtée au premier geste du visiteur.
    if (rotationAuto) {
      orbite.autoRotate = true;
      orbite.autoRotateSpeed = 1.5;
      orbite.addEventListener("start", () => { orbite.autoRotate = false; });
    }
    orbite.enablePan = false;

    const racine = new THREE.Group();
    sc.add(racine);

    /* Cadrage sur toute la scène (sol + meubles) : recul à la demi-diagonale
       de sa boîte englobante, pour que tout tienne dans les deux axes de vue.
       Algorithme identique à `MobilierViewer3D.tsx`, appliqué ici à une boîte
       qui contient plusieurs objets plutôt qu'un seul. */
    /* La hauteur de la caméra, en part du recul. 0,4 est l'angle historique du
       lounge — l'œil d'un visiteur debout. Avec un écran, il faut passer
       PAR-DESSUS les toits de tente, sinon la rangée le masque entièrement :
       c'est ce qu'on a vu en prod le 25/08/2026, l'écran réduit à un timbre
       entre deux tentes. */
    /* `azimut` : cadrer DEPUIS cet angle au lieu de garder l'angle courant. Le
       recul dépend de la direction — une scène longue et étroite demande bien
       plus de champ vue de biais que vue dans l'axe. Cadrer d'abord puis
       tourner gardait le recul de l'ANCIEN angle : trop loin, ou dedans. */
    const cadrer = (azimut?: number) => {
      const boite = new THREE.Box3().setFromObject(racine);
      if (boite.isEmpty()) return;
      /* Une vue choisie survit au plein écran et aux recompositions. */
      if (azimut === undefined && vueFixee.current) { appliquerVue(vueFixee.current, false); return; }
      const centre = boite.getCenter(new THREE.Vector3());
      const off = cam.position.clone().sub(orbite.target);
      const az = azimut ?? (off.x || off.y ? Math.atan2(off.y, off.x) : -0.9);
      const direction = new THREE.Vector3(Math.cos(az) * 0.92, Math.sin(az) * 0.92, elevationRef.current).normalize();
      const recul = reculPourBoite(boite, direction, cam.fov, cam.aspect);
      orbite.target.copy(centre);
      cam.position.copy(centre).addScaledVector(direction, recul);
      orbite.minDistance = recul * 0.5;
      orbite.maxDistance = recul * 2.4;
      orbite.update();
    };

    const appliquerVue = (vue: Vue, anime: boolean) => {
      const boite = new THREE.Box3().setFromObject(racine);
      if (boite.isEmpty()) return;
      const face = avecEcran.current ? Math.PI / 2 : -Math.PI / 2;
      const pose = poseVue(vue, boite, { azimutFace: face, fov: cam.fov, aspect: cam.aspect });
      orbite.minDistance = Math.min(orbite.minDistance, pose.distance * 0.9);
      orbite.maxDistance = Math.max(orbite.maxDistance, pose.distance * 1.1);
      vueFixee.current = vue;
      visee.current.anime = false;
      const duree = anime ? dureeTransition() : 0;
      if (duree > 0) {
        transition.current.lancer({ position: cam.position.clone(), cible: orbite.target.clone() }, pose, performance.now(), duree);
      } else {
        transition.current.annuler();
        cam.position.copy(pose.position);
        orbite.target.copy(pose.cible);
        orbite.update();
      }
    };
    allerVue.current = appliquerVue;

    const dimensionner = () => {
      const larg = el.clientWidth || 1;
      const haut = el.clientHeight || 1;
      cam.aspect = larg / haut;
      cam.updateProjectionMatrix();
      rendu.setSize(larg, haut, false);
    };
    dimensionner();
    const ro = new ResizeObserver(() => { dimensionner(); cadrer(); });
    ro.observe(el);

    /* Rotation de vitrine après 6 s sans geste ; tout geste la suspend. */
    const REPOS_MS = 6000;
    let derniereAction = performance.now();
    const reveiller = () => { derniereAction = performance.now(); };
    orbite.addEventListener("start", reveiller);
    /* Le visiteur reprend la main : la vue choisie s'efface. */
    const reprendre = () => { transition.current.annuler(); vueFixee.current = null; };
    orbite.addEventListener("start", reprendre);

    const Z_SOL = 0.05; // la caméra ne descend jamais sous 5 cm du sol
    let raf = 0;
    const boucle = () => {
      raf = requestAnimationFrame(boucle);
      const dist = cam.position.distanceTo(orbite.target);
      orbite.maxPolarAngle = dist > 0
        ? Math.acos(Math.max(-1, Math.min(1, (Z_SOL - orbite.target.z) / dist)))
        : Math.PI / 2;
      /* La vitrine ne tourne QUE si les parois s'effacent : avec des parois
         opaques (`effacerParois={false}`), la rotation finissait toujours par
         braquer un mur — le visiteur déposait son image sur les meubles et ne
         voyait qu'une tente fermée, « rien ne se passe » (vécu par Daniel,
         24/08/2026). Une scène qui ne se laisse pas traverser du regard reste
         là où on l'a laissée. */
      const off = cam.position.clone().sub(orbite.target);
      const azCourant = Math.atan2(off.y, off.x);
      const rH = Math.hypot(off.x, off.y);
      const tourner = (az: number) => {
        cam.position.set(
          orbite.target.x + rH * Math.cos(az),
          orbite.target.y + rH * Math.sin(az),
          cam.position.z,
        );
      };
      /* Un trajet vers une vue toute prête passe avant tout ; puis le côté
         qu'on vient de cliquer, AVANT la vitrine : une caméra qui dérive
         pendant qu'elle vise n'arriverait jamais. */
      const versVue = transition.current.avancer(performance.now());
      const vise = versVue ? null : prochainAzimut(visee.current, azCourant);
      if (versVue) {
        cam.position.copy(versVue.position);
        orbite.target.copy(versVue.cible);
        derniereAction = performance.now();
      } else if (vise !== null) {
        tourner(vise);
        derniereAction = performance.now();
      } else if (effacerParoisRef.current && !vueFixee.current && performance.now() - derniereAction > REPOS_MS) {
        tourner(azCourant + 0.0012);
      }
      orbite.update();
      /* La paroi entre la caméra et le lounge s'efface, les autres restent :
         on voit SA tente construite ET son mobilier dessous, quel que soit
         l'angle. Le critère est l'azimut du côté (posé par `construireAbri`)
         contre celui de la caméra ; le fondu est amorti pour qu'une paroi ne
         claque pas en tournant. Les vitres modulent leur opacité PROPRE
         (`opBase`), jamais un 1 fixe — une vitre PVC n'est pas opaque. */
      const groupeAbri = racine.userData.abri as THREE.Group | null | undefined;
      if (groupeAbri) {
        const versCam = cam.position.clone().sub(orbite.target);
        const plat = Math.hypot(versCam.x, versCam.y) || 1;
        for (const sous of groupeAbri.children) {
          const azimut = sous.userData.azimutAbri as number | null | undefined;
          const mats = sous.userData.matsAbri as THREE.Material[] | undefined;
          if (azimut == null || !mats?.length) continue;
          const rad = azimut * RAD;
          const dot = (Math.sin(rad) * versCam.x + Math.cos(rad) * versCam.y) / plat;
          /* Effacement débrayé : aucune paroi n'est « devant », toutes glissent
             vers leur opacité propre — la tente reste entière sous tous les
             angles. */
          const devant = effacerParoisRef.current && dot > 0.35;
          for (const mt of mats) {
            const opBase = (mt.userData.opBase as number | undefined) ?? 1;
            const cible = devant ? opBase * 0.12 : opBase;
            mt.opacity += (cible - mt.opacity) * 0.16;
            /* Une paroi presque pleine réécrit la profondeur (sinon les meubles
               se voient au travers par tri) ; effacée, elle ne la bloque plus. */
            mt.depthWrite = mt.opacity > opBase * 0.7 && opBase > 0.9;
          }
        }
      }
      rendu.render(sc, cam);
      projeter(cam);
    };
    boucle();

    /* Capture pour la demande de devis : on redessine puis on recopie sur fond
       clair — le tampon WebGL n'est pas conservé entre deux images, et le JPEG
       ne connaît pas la transparence. Même recette que le viewer tente. */
    {
      const prendre = (format: "image/jpeg" | "image/png" = "image/jpeg") => {
        rendu.render(sc, cam);
        const c = document.createElement("canvas");
        c.width = rendu.domElement.width;
        c.height = rendu.domElement.height;
        const ctx = c.getContext("2d");
        if (!ctx) return null;
        ctx.fillStyle = "#F5F8FA";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(rendu.domElement, 0, 0);
        return format === "image/png" ? c.toDataURL("image/png") : c.toDataURL("image/jpeg", 0.72);
      };
      /* La MÊME capture sert au devis et à l'impression. */
      captureInterne.current = prendre;
      if (captureRef) captureRef.current = prendre;
    }

    /* Avec un écran, la vue naturelle est celle du spectateur : on se place
       DERRIÈRE les assises, l'écran au fond. L'angle historique regardait les
       canapés de face — donc, un écran posé, on n'en aurait vu que le dos.
       Posée une seule fois, à l'apparition de l'écran : ensuite l'angle
       appartient à celui qui tourne la scène. */
    const regarderDepuisAzimut = (az: number) => {
      const d = cam.position.clone().sub(orbite.target);
      const rayon = Math.hypot(d.x, d.y) || 1;
      cam.position.set(
        orbite.target.x + Math.cos(az) * rayon,
        orbite.target.y + Math.sin(az) * rayon,
        cam.position.z,
      );
      orbite.update();
    };
    const regarderDepuisLesAssises = () => regarderDepuisAzimut(Math.PI * 0.42);
    /* L'arche est DEVANT la tente, du côté de la caméra (voir sa pose plus
       bas). Même azimut que depuis les assises, mais CADRÉ depuis cet azimut.
       L'ancien geste — cadrer, puis tourner en gardant le rayon — gardait le
       recul de l'angle d'avant : la caméra atterrissait sous l'arche (pied
       géant, linteau hors champ, prod du 16/09/2026). On avait compensé par un
       facteur de recul (1,8 puis 1,15 puis 1,4) : la scène devenait minuscule
       (« resserre le cadre », 17/09/2026). Le recul juste est celui que
       `reculPourBoite` calcule POUR cette direction : il compte la demi-
       profondeur de la boîte, donc la caméra reste devant l'arche, et la
       scène remplit le cadre. Plus aucun facteur. */
    const regarderVersLArche = () => cadrer(Math.PI * 0.42);

    outils.current = { loader: chargeurGLB(), racine, cadrer, reveiller, regarderDepuisLesAssises, regarderVersLArche };

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      orbite.removeEventListener("start", reveiller);
      orbite.removeEventListener("start", reprendre);
      orbite.dispose();
      libererRendu(rendu);
      rendu.domElement.remove();
      outils.current = null;
      // Pas de dispose() sur les géométries/matériaux des meubles : ils sont
      // PARTAGÉS avec le gabarit en cache module (voir `cacheGLB`), qui doit
      // rester utilisable pour un prochain montage sans retélécharger.
    };
  }, []);

  /* ── Composition : un sol + un exemplaire par pose, cadrage refait ──── */
  useEffect(() => {
    const o = outils.current;
    if (!o) return;
    const gen = ++generation.current;
    const meubles = implantation.meubles;

    /* `allSettled`, jamais `all` : un seul modèle en échec ne doit pas emporter
       la scène entière. Avec `all`, une coupure sur un pouf laissait le client
       devant un écran de chargement éternel — sol et cinquante-neuf autres
       meubles compris — sans le moindre message. On pose ce qui est arrivé, et
       on compte ce qui manque. */
    /* Les éléments manquants restent annoncés, même si le reste est visible. */
    const abriPromis = abri ? construireAbri(o.loader, abri) : Promise.resolve({ groupe: null, echecs: 0 });

    const ecranPromis: Promise<EcranCharge | null> = ecran
      ? chargerEcranGlb(o.loader, ecran.gamme)
          .then((e) => {
            const t = poserTaille(e, ecran.toileLargeurM, ecran.baseImageM ?? null);
            /* AU NORD du sol (y négatif), face aux assises : c'est le repère du
               moteur d'implantation, où `rotation: 0` veut dire « face à
               l'écran ». La face de projection du modèle regarde le nord, d'où
               le demi-tour. Hors du rectangle de sol — un écran n'est pas un
               meuble, il ne prend pas la place d'un canapé — et d'autant plus
               reculé qu'il est grand : un 10 m à un mètre du premier rang se
               regarde le nez en l'air. */
            e.groupe.rotation.z = Math.PI;
            const recul = Math.max(RECUL_ECRAN_M, t.largeurM);
            e.groupe.position.set(0, -(implantation.sol.profondeurM / 2 + recul), 0);
            return e;
          })
          .catch(() => null)
      : Promise.resolve(null);

    const archePromis: Promise<ArcheCharge | null> = arche
      ? chargerArcheGlb(o.loader, arche.forme)
          .then((a) => {
            poserTailleArche(a, arche);
            /* La POSITION se pose plus bas, une fois le reste de la scène
               construit — voir le commentaire à l'endroit où elle s'applique.
               Ici on ne fait que charger et mettre à l'échelle. */
            return a;
          })
          .catch(() => null)
      : Promise.resolve(null);

    /* Les gens : un chargement par FICHIER, pas par personne — deux hommes
       assis partagent le même gabarit, comme deux canapés identiques. */
    const gens = implantation.personnes ?? [];
    const silhouettesPromises = Promise.all(
      gens.map(pose => {
        const modele = pose.modele;
        return chargerGLB(o.loader, urlPersonne(modele.fichier))
          .then((gabarit) => ({ pose, modele, gabarit }))
          .catch(() => null);
      }),
    ).then((r) => r.filter((x): x is NonNullable<typeof x> => x !== null));

    /* Les COUREURS de l'arche : mêmes gabarits que les silhouettes, mais leur
       place ne se connaît qu'une fois l'arche posée — ils se chargent ici,
       se posent plus bas. Sans arche, personne ne court. */
    const coureursPromises = Promise.all(
      (arche ? coureursArche() : []).map((pose) =>
        chargerGLB(o.loader, urlPersonne(pose.modele.fichier))
          .then((gabarit) => ({ pose, modele: pose.modele, gabarit }))
          .catch(() => null),
      ),
    ).then((r) => r.filter((x): x is NonNullable<typeof x> => x !== null));

    Promise.all([
      Promise.allSettled(
        meubles.map((pose) => chargerGLB(o.loader, urlMeuble(pose.slug)).then((gabarit) => ({ pose, gabarit }))),
      ),
      abriPromis,
      silhouettesPromises,
      ecranPromis,
      archePromis,
      coureursPromises,
    ]).then(([resultats, abriCharge, silhouettes, ecranCharge, archeCharge, coureurs]) => {
      const encore = outils.current;
      /* Une réponse en retard (implantation changée entre-temps) ne doit pas
         écraser la dernière composition demandée. */
      if (!encore || generation.current !== gen) return;

      const poses = resultats
        .filter((r): r is PromiseFulfilledResult<{ pose: MeublePose; gabarit: THREE.Group }> => r.status === "fulfilled")
        .map((r) => r.value);
      /* Les meubles manqués PLUS les pièces d'abri manquées : la bannière dit
         tout ce qui manque à la scène, la tente partielle comprise. */
      setEchecs(resultats.length - poses.length + abriCharge.echecs + (ecran && !ecranCharge ? 1 : 0) + (arche && !archeCharge ? 1 : 0));

      disposerSol(encore.racine.children.find((c) => c instanceof THREE.Mesh) ?? null);
      encore.racine.clear();
      if (afficherSol) encore.racine.add(construireSol(implantation.sol));

      const elementsMesures: { objet: THREE.Object3D; precis?: boolean }[] = [];
      for (const { pose, gabarit } of poses) {
        // Support en mètres (position/rotation de la pose), le gabarit
        // cloné reste en millimètres : la mise à l'échelle 0,001 vit sur ce
        // support, pas sur `racine`, puisque chaque meuble a sa propre pose.
        const support = new THREE.Group();
        support.position.set(pose.x, pose.z, 0);
        support.rotation.z = pose.rotation;
        support.scale.setScalar(MM_EN_M);
        const corps = gabarit.clone(true);
        /* Le quart de tour correctif vit sur le CLONE : la pose du meuble reste
           celle du moteur, la géométrie du fichier vient s'y aligner. */
        corps.rotation.z = LACET_MEUBLE[pose.slug] ?? 0;
        /* La teinte du client, posée sur le clone : le gabarit en cache garde la
           sienne pour le meuble suivant. */
        const cle = habillages?.[pose.slug] ?? HABILLAGE_DEFAUT;
        const visuel = habillage(cle).perso ? visuels?.[pose.slug] : undefined;
        /* Le visuel prime sur la teinte : c'est ce que le client verra imprimé.
           Les GLB du mobilier portent tous leurs UV, la housse se couvre donc
           vraiment — ce n'est pas un aplat de couleur moyenne. */
        const mat = visuel ? materiauVisuel(pose.slug, visuel) : materiauTeinte(gabarit, cle);
        if (mat) corps.traverse((o) => { if (o instanceof THREE.Mesh) o.material = mat; });
        // Seul le GLB du fauteuil MOB CFSF1 présente un écart constaté.
        const cotes = pose.slug === "canape-simple" ? catalogue?.[pose.slug] : undefined;
        const meuble = calerMobilierAuCatalogue(corps, cotes);
        support.add(meuble);
        encore.racine.add(support);
        elementsMesures.push({ objet: support, precis: meuble !== corps });
      }

      /* Les silhouettes se déduisent des meubles RÉELLEMENT posés — jamais du
         panier : on ne dessine pas quelqu'un assis sur un canapé qui n'a pas
         trouvé sa place. Elles arrivent avec les gabarits déjà chargés ; une
         qui manque ne prive la scène ni de son mobilier ni de son abri. */
      for (const { pose, modele, gabarit } of silhouettes) {
        encore.racine.add(poserSilhouette(gabarit, pose, modele));
      }

      /* L'abri APRÈS les meubles : il englobe la scène, et le cadrage doit le
         prendre en compte — sinon la caméra serre sur le mobilier et coupe le
         toit. Référencé sur la racine : c'est là que la boucle de rendu vient
         chercher les parois à effacer devant la caméra. */
      const groupeAbri = abriCharge.groupe;
      if (groupeAbri) {
        encore.racine.add(groupeAbri);
        elementsMesures.push({ objet: groupeAbri });
      }
      encore.racine.userData.abri = groupeAbri ?? null;

      /* L'écran DANS la racine : le cadrage l'embrasse comme le reste, sinon la
         caméra serre sur les meubles et le coupe. */
      if (ecranCharge) {
        encore.racine.add(ecranCharge.groupe);
        elementsMesures.push({ objet: ecranCharge.groupe });
        /* Un appoint DE FACE, comme dans `EcranViewer` et pour la même raison :
           le ciel du lounge éclaire par le haut, ce qui convient à des meubles
           arrondis. Un écran est un plan vertical entier — il n'en reçoit que
           la moitié, et la toile blanche sort GRISE. Vérifié en prod le
           25/08/2026 avant de poser cette lampe. Elle vit dans la racine, donc
           elle disparaît avec la recomposition, comme l'écran lui-même. */
        const appoint = new THREE.DirectionalLight(0xffffff, 0.85);
        appoint.position.set(0, 12, 6);
        encore.racine.add(appoint, appoint.target);
      }

      /* L'arche DANS la racine, même raison que l'écran : le cadrage doit
         l'embrasser, sinon la caméra serre sur les meubles et la coupe.
         ⚠️ La position se MESURE sur ce que la scène a VRAIMENT construit
         jusqu'ici (sol, meubles, abri, écran) — pas sur `sol` seul, qui ne
         représente que la zone de pose des meubles. Une tente déborde
         largement de cette zone (auvent, structure) ; poser l'arche à
         `sol.profondeurM / 2` la plaçait SOUS la tente, invisible (constaté en
         prod le 16/09/2026).
         DEVANT, SUR LE CÔTÉ, PAS DE FACE (Daniel, 16/09/2026). Devant = au
         NORD (y négatif) : c'est là que la tente s'ouvre — le même côté que
         l'écran, « face aux assises ». La poser au sud la mettait DERRIÈRE la
         tente, contre la paroi fermée. Sur le côté = au bout droit du front,
         pas en travers de l'entrée. Tournée d'un quart de tour : on la
         traverse en courant LE LONG du front de la tente, comme une ligne
         d'arrivée passe devant un stand de ravitaillement — de face, elle
         barrait l'entrée. L'essai « parallèle au front » (v0.58.9-10) a été
         rejeté par Daniel le 17/09/2026 : cette pose est la bonne. */
      if (archeCharge) {
        const boiteAvant = new THREE.Box3().setFromObject(encore.racine);
        const boiteArche = new THREE.Box3().setFromObject(archeCharge.groupe);
        const largeurArche = boiteArche.max.x - boiteArche.min.x;
        const bordNord = boiteAvant.isEmpty() ? 0 : boiteAvant.min.y;
        const bordDroit = boiteAvant.isEmpty() ? 0 : boiteAvant.max.x;
        const yArche = bordNord - RECUL_ARCHE_M - largeurArche / 2;
        archeCharge.groupe.rotation.z = Math.PI / 2;
        archeCharge.groupe.position.set(bordDroit, yArche, 0);
        encore.racine.add(archeCharge.groupe);
        elementsMesures.push({ objet: archeCharge.groupe });
        /* Les coureurs traversent l'arche LE LONG du front de la tente : leur
           `x` relatif court sur la ligne d'arrivée (l'axe x monde, l'arche
           étant tournée d'un quart de tour), leur `z` relatif sur la ligne
           elle-même — décalés à l'endroit exact où l'arche vient d'être posée. */
        for (const { pose, modele, gabarit } of coureurs) {
          encore.racine.add(poserSilhouette(gabarit, { ...pose, x: bordDroit + pose.x, z: yArche + pose.z }, modele));
        }
      }

      /* Le cadrage AVANT l'orientation : `cadrer()` fixe la distance depuis la
         boîte à l'angle courant ; pour l'écran, l'orientation tourne autour ;
         pour l'arche, elle RECADRE depuis son propre azimut (voir
         `regarderVersLArche`). */
      const boiteCotes = new THREE.Box3();
      for (const { objet, precis } of elementsMesures) boiteCotes.expandByObject(objet, precis);
      changerLignes(lignesEncombrement(boiteCotes));
      encore.cadrer();
      if (ecranCharge && !ecranOriente.current) {
        ecranOriente.current = true;
        /* L'arrivée d'un écran réoriente la scène : une vue choisie avant lui
           n'a plus de sens — la face vient de changer. */
        vueFixee.current = null;
        encore.regarderDepuisLesAssises();
      } else if (!ecranCharge && archeCharge && !archeOriente.current) {
        vueFixee.current = null;
        /* Priorité à l'écran s'il y en a un — c'est lui qu'on regarde, l'arche
           n'est qu'une entrée. Sans écran (l'arrivée de course), l'arche EST
           le sujet : le visiteur qui ouvre le scénario la voit de face. */
        archeOriente.current = true;
        encore.regarderVersLArche();
      }
      if (!ecran) ecranOriente.current = false;
      if (!arche) archeOriente.current = false;

      encore.reveiller();
      setPret(true);
    });
  }, [implantation, catalogue, abri, ecran, arche, habillages, visuels, afficherSol, changerLignes]);

  /* ── Choisir un côté = l'abri le présente de face ────────────────────── */
  useEffect(() => {
    if (!pret || !abri || !coteActif) return;
    const m = modeleTente(abri.modele);
    if (!(m.cotes as readonly string[]).includes(coteActif)) return;
    /* Cliquer un côté, c'est demander ce côté : la vue toute prête s'efface. */
    transition.current.annuler();
    vueFixee.current = null;
    viser(visee.current, m, coteActif);
  }, [coteActif, abri, pret]);

  return (
    /* Le fond du studio est peint ICI, par la scène. Il était écrit en dur dans
       chaque page qui la montait — trois fois, dans deux dépôts — et le cliquet
       hex-inline du CRM le refusait à juste titre. Ce n'est pas une couleur de
       thème : c'est le gris-bleu du fond de prise de vue, il ne suit ni le mode
       sombre du site ni celui du CRM. */
    <div ref={hote} className="relative w-full h-full" style={{ backgroundColor: FOND_SCENE }}>
      {/* Agrandir et imprimer : le lounge se montre au client et se glisse dans
          un dossier, exactement comme la tente. */}
      <OutilsVue hote={hote} cotes={pret && !sansWebgl && disponibles ? canevas : undefined} capture={(format) => captureInterne.current?.(format) ?? null} libelles={libellesOutils}
        vues={VUES.map((cle) => ({ cle, aller: () => allerVue.current(cle, true) }))} nomFichier={nomFichierImage} />
      {sansWebgl && <SansWebgl label={labelSansWebgl} />}
      {!pret && !sansWebgl && labelChargement && (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-[#2E4A5E]/70">
          {labelChargement}
        </span>
      )}
      {/* Une scène incomplète le dit. Un meuble absent d'un décor sans un mot,
          c'est un client qui croit avoir tout vu. */}
      {pret && echecs > 0 && labelEchec && (
        <span className="absolute bottom-2 left-2 right-2 rounded bg-[#2E4A5E]/85 px-3 py-1.5 text-center text-xs text-white">
          {labelEchec(echecs)}
        </span>
      )}
    </div>
  );
}
