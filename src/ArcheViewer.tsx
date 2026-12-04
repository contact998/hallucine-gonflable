import { eclairerStudio, reculPourBoite } from "./renduStudio.js";
/*
 * La scène 3D d'UNE arche gonflable, seule, habillée — le visuel du
 * configurateur d'arche.
 *
 * Mêmes conventions que l'écran et le lounge : Z vertical, fond de studio, ciel
 * et soleil, la personne de 1,75 m pour l'échelle. Elle se tient SOUS l'arche,
 * au milieu du passage : c'est la question que pose un organisateur de course —
 * « est-ce que ça passe ? » — et la réponse que donnent les planches du
 * fournisseur.
 *
 * L'arche arrive À SA TAILLE catalogue (`calerArche`, un facteur par axe) et
 * HABILLÉE : une teinte de fond, un visuel sur la face avant, un autre — ou le
 * même — sur la face arrière. Les faces sont trouvées et projetées par
 * `archeFaces.ts` ; le dessin de chaque face est `composerFaceArche`, le même
 * canevas que le plan coté (`PlanArche`) montre. Les flancs gardent la teinte.
 *
 * Changer de taille ou d'habillage ne recharge RIEN : trois facteurs d'échelle
 * et deux textures pour le GLB. Les arches rectangulaires et à pieds sont
 * construites aux cotes du catalogue, avec la même mise en scène.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { chargeurGLB } from "./chargeurGlb.js";
import { FOND_SCENE, urlPersonne } from "./vue3d.js";
import { archeVue3dDisponible, type GammeArche3D } from "./arche.js";
import { chargerArcheGlb, creerArcheParametrique, poserTailleArche } from "./archeGlb.js";
import { GROUPE_ARRIERE, GROUPE_AVANT, GROUPE_FLANC, matiereArche, preparerFacesArche } from "./archeFaces.js";
import { composerFaceArche, type CotesArche } from "./archePlan.js";
import { hexDeTeinte } from "./couleurs.js";
import { cleVisuelPose, type VisuelPose } from "./pose.js";
import { chargerImage } from "./visuel.js";
import { OutilsVue, type LibellesOutils } from "./OutilsVue.js";
import { formatCote3d, useCotes3d } from "./cotes3d.js";
import { lignesCotesArche } from "./cotesArche3d.js";
import { creerRendu, libererRendu, SansWebgl, LABEL_SANS_WEBGL } from "./SansWebgl.js";

const TAILLE_HOMME_M = 1.75;

/* L'angle de présentation : de trois quarts, un peu au-dessus — celui de
   l'écran, qui montre la face ET l'épaisseur du boudin. La face arrière se
   présente du côté opposé, symétriquement. */
const AZIMUT_AVANT = THREE.MathUtils.degToRad(-24);
const POLAIRE = THREE.MathUtils.degToRad(78);

type Props = {
  /** La forme du catalogue CRM (`ArcheItem.forme`). */
  forme: GammeArche3D;
  /** Les trois cotes du catalogue, en mètres (`ArcheItem.*Cm / 100`), jamais
   *  écrites dans une page. */
  largeurM: number;
  hauteurM: number;
  profondeurM: number;
  /** Longueur d’un tube au sol, pour les arches à pieds. */
  longueurPiedsM?: number;
  anglesDroits?: boolean;
  /** Géométrie des demi-arches en L, vue depuis la face avant. */
  diametreHorizontalM?: number;
  montantDroite?: boolean;
  /** La teinte de fond — une clé de nuancier, lue par `hexDeTeinte`. Défaut :
   *  le blanc, la toile nue. */
  teinte?: string;
  /** Le visuel de la face avant, ou rien. */
  visuelAvant?: VisuelPose | null;
  /** Celui de la face arrière — le même objet que `visuelAvant` quand le
   *  client veut le même des deux côtés. */
  visuelArriere?: VisuelPose | null;
  /** La face que la caméra présente : on règle l'arrière, on regarde l'arrière. */
  face?: "avant" | "arriere";
  /** La personne de 1,75 m sous l'arche. Vrai par défaut — c'est l'échelle. */
  silhouette?: boolean;
  /** Reçoit la fonction de capture (JPEG data-URL) — jointe à la demande de devis. */
  captureRef?: React.MutableRefObject<(() => string | null) | null>;
  labelChargement?: string;
  /** Dit que la 3D manque — forme sans modèle, ou fichier injoignable. */
  labelEchec?: string;
  /** Affiché à la place de la scène quand le navigateur refuse WebGL. */
  labelSansWebgl?: string;
  /** Le libellé du bouton qui relance un chargement raté. Absent : pas de bouton. */
  labelReessayer?: string;
  libellesOutils?: LibellesOutils;
  formatCote?: (metres: number) => string;
  cotesParDefaut?: boolean;
};

type Dimensions = Pick<Props, "largeurM" | "hauteurM" | "profondeurM" | "longueurPiedsM" | "diametreHorizontalM" | "montantDroite">;

type Outils = {
  poser: (dim: Dimensions) => void;
  flanc: THREE.MeshStandardMaterial;
  avant: THREE.MeshStandardMaterial;
  arriere: THREE.MeshStandardMaterial;
  homme: THREE.Group;
  anisotropie: number;
  cadrer: (dim: Dimensions, face: "avant" | "arriere") => void;
};

export default function ArcheViewer({
  forme, largeurM, hauteurM, profondeurM, longueurPiedsM, anglesDroits = false, diametreHorizontalM, montantDroite, teinte = "blanc",
  visuelAvant = null, visuelArriere = null, face = "avant", silhouette = true,
  captureRef, labelChargement, labelEchec, labelReessayer, labelSansWebgl = LABEL_SANS_WEBGL, libellesOutils, formatCote = formatCote3d, cotesParDefaut,
}: Props) {
  const hote = useRef<HTMLDivElement>(null);
  const { canevas, disponibles, changerLignes, projeter } = useCotes3d();
  const captureInterne = useRef<(() => string | null) | null>(null);
  const [pret, setPret] = useState(false);
  const [echec, setEchec] = useState(false);
  const [sansWebgl, setSansWebgl] = useState(false);
  /* Relancer après un échec : un compteur qui remonte la scène. */
  const [essai, setEssai] = useState(0);
  const outils = useRef<Outils | null>(null);
  const modelisee = archeVue3dDisponible(forme, longueurPiedsM);
  const parametrique = forme === "pieds" || forme === "ronde" || forme === "demi" || anglesDroits;

  /* ── Mise en place : à chaque forme, et à chaque nouvel essai ────────── */
  useEffect(() => {
    const el = hote.current;
    if (!el) return;
    setPret(false);
    setEchec(false);
    if (!modelisee) { setEchec(true); return; }

    const sc = new THREE.Scene();
    sc.background = new THREE.Color(FOND_SCENE);
    eclairerStudio(sc);
    /* L'appoint de face de l'écran, pour la même raison : une face d'arche est
       un plan vertical, le ciel ne l'éclaire qu'à moitié. Deux, un par face —
       l'arrière se regarde aussi. */
    const appoint = new THREE.DirectionalLight(0xffffff, 0.7);
    appoint.position.set(-2, -8, 3);
    const appointArriere = new THREE.DirectionalLight(0xffffff, 0.45);
    appointArriere.position.set(2, 8, 3);
    sc.add(appoint, appointArriere);

    const rendu = creerRendu({ antialias: true });
    if (!rendu) { setSansWebgl(true); return; }
    rendu.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    rendu.outputColorSpace = THREE.SRGBColorSpace;
    /* Taille prise du CSS, jamais des pixels — voir EcranViewer : sans ça le
       canevas s'agrandit à chaque redimensionnement. */
    rendu.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
    el.appendChild(rendu.domElement);

    const cam = new THREE.PerspectiveCamera(34, 1, 0.05, 400);
    cam.up.set(0, 0, 1); // Z vertical AVANT l'orbite, sinon la scène bascule

    const sol = new THREE.Mesh(
      new THREE.PlaneGeometry(200, 200),
      new THREE.MeshStandardMaterial({ color: 0xe3e8ec, roughness: 0.95, metalness: 0 }),
    );
    sol.position.z = -0.002;
    sc.add(sol);

    const homme = new THREE.Group();
    sc.add(homme);

    const orbite = new OrbitControls(cam, rendu.domElement);
    orbite.enableDamping = true;
    orbite.dampingFactor = 0.08;
    orbite.enablePan = false;
    orbite.maxPolarAngle = Math.PI * 0.495; // jamais sous le sol

    let dernier: { dim: Dimensions; face: "avant" | "arriere" } | null = null;
    /* Cadrer DEPUIS l'azimut voulu, jamais tourner après coup : le recul dépend
       de la direction (leçon de l'arche du lounge, v0.58.12). */
    const cadrer = (dim: Dimensions, f: "avant" | "arriere") => {
      dernier = { dim, face: f };
      const a = f === "avant" ? AZIMUT_AVANT : Math.PI + AZIMUT_AVANT;
      const direction = new THREE.Vector3(
        Math.sin(POLAIRE) * Math.sin(a), -Math.sin(POLAIRE) * Math.cos(a), Math.cos(POLAIRE),
      );
      const cible = new THREE.Vector3(0, 0, dim.hauteurM * 0.47);
      const demi = dim.largeurM / 2 + 0.3;
      const profondeur = Math.max(dim.profondeurM, (dim.longueurPiedsM ?? 0) / 2);
      const boite = new THREE.Box3(
        new THREE.Vector3(-demi, -profondeur, 0),
        new THREE.Vector3(demi, profondeur, dim.hauteurM),
      );
      const rayon = reculPourBoite(boite, direction, cam.fov, cam.aspect);
      cam.position.copy(cible).addScaledVector(direction, rayon);
      cam.lookAt(cible);
      orbite.target.copy(cible);
      orbite.minDistance = rayon * 0.3;
      orbite.maxDistance = rayon * 3;
      orbite.update();
    };

    const redimensionner = () => {
      const l = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      rendu.setSize(l, h, false);
      cam.aspect = l / h;
      cam.updateProjectionMatrix();
      if (dernier) cadrer(dernier.dim, dernier.face);
    };
    redimensionner();
    const ro = new ResizeObserver(redimensionner);
    ro.observe(el);

    let raf = 0;
    const boucle = () => {
      raf = requestAnimationFrame(boucle);
      orbite.update();
      rendu.render(sc, cam);
      projeter(cam);
    };
    boucle();

    /* La capture pour le devis : redessiner puis recopier sur fond clair — le
       tampon WebGL n'est pas conservé, et le JPEG ignore la transparence. */
    const prendre = () => {
      rendu.render(sc, cam);
      const c = document.createElement("canvas");
      c.width = rendu.domElement.width;
      c.height = rendu.domElement.height;
      const ctx = c.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = FOND_SCENE;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(rendu.domElement, 0, 0);
      return c.toDataURL("image/jpeg", 0.72);
    };
    captureInterne.current = prendre;
    if (captureRef) captureRef.current = prendre;

    const flanc = matiereArche();
    const avant = matiereArche();
    const arriere = matiereArche();
    const materiaux: THREE.Material[] = [];
    materiaux[GROUPE_FLANC] = flanc;
    materiaux[GROUPE_AVANT] = avant;
    materiaux[GROUPE_ARRIERE] = arriere;

    let vivant = true;
    const loader = chargeurGLB();

    let maquette: THREE.Group | undefined;
    const retirerMaquette = () => {
      if (!maquette) return;
      const geometries = new Set<THREE.BufferGeometry>();
      maquette.traverse((o) => {
        if (o instanceof THREE.Mesh) geometries.add(o.geometry);
      });
      geometries.forEach((g) => g.dispose());
      sc.remove(maquette);
    };
    const chargerArche = parametrique ? Promise.resolve(null) : chargerArcheGlb(loader, forme).then((a) => {
      preparerFacesArche(a.groupe, a.mesures);
      a.groupe.traverse((o) => {
        const maille = o as THREE.Mesh;
        if (maille.isMesh) maille.material = materiaux;
      });
      sc.add(a.groupe);
      return a;
    });

    const chargerHomme = loader.loadAsync(urlPersonne("homme-debout")).then((gltf) => {
      /* Fichier Y-vertical : le quart de tour est sur le MODÈLE, jamais sur la scène. */
      gltf.scene.rotation.x = Math.PI / 2;
      const b = new THREE.Box3().setFromObject(gltf.scene);
      const f = TAILLE_HOMME_M / (b.max.z - b.min.z);
      gltf.scene.scale.setScalar(f);
      gltf.scene.position.z = -b.min.z * f;
      gltf.scene.traverse((o) => {
        const maille = o as THREE.Mesh;
        if (!maille.isMesh) return;
        const mat = maille.material as THREE.MeshStandardMaterial;
        mat.color = new THREE.Color(0x9fb0bd);
        mat.metalness = 0;
        mat.roughness = 1;
      });
      homme.add(gltf.scene);
    });

    void Promise.all([chargerArche, chargerHomme.catch(() => null)])
      .then(([a]) => {
        if (!vivant) return;
        outils.current = {
          poser: (dim) => {
            if (a) {
              poserTailleArche(a, dim);
            } else {
              const nouvelle = creerArcheParametrique(forme, dim, materiaux, {
                anglesDroits, longueurPiedsM: forme === "pieds" ? dim.longueurPiedsM : undefined,
                diametreHorizontalM: dim.diametreHorizontalM, montantDroite: dim.montantDroite,
              });
              retirerMaquette();
              maquette = nouvelle;
              sc.add(maquette);
            }
          },
          flanc, avant, arriere, homme, cadrer,
          anisotropie: rendu.capabilities.getMaxAnisotropy(),
        };
        setPret(true);
      })
      .catch(() => { if (vivant) setEchec(true); });

    return () => {
      vivant = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      orbite.dispose();
      retirerMaquette();
      for (const m of [flanc, avant, arriere]) { m.map?.dispose(); m.dispose(); }
      libererRendu(rendu);
      rendu.domElement.remove();
      outils.current = null;
      captureInterne.current = null;
      if (captureRef) captureRef.current = null;
    };
    // Remonté à chaque FORME (un autre fichier) et à chaque nouvel essai, jamais
    // à chaque taille ni à chaque teinte : celles-là se rejouent plus bas.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forme, essai, modelisee, parametrique, anglesDroits]);

  /* ── La taille : trois facteurs d'échelle, puis le cadrage ──────────── */
  useEffect(() => {
    const o = outils.current;
    if (!pret || !o) return;
    try {
      o.poser({ largeurM, hauteurM, profondeurM, longueurPiedsM, diametreHorizontalM, montantDroite });
    } catch {
      setEchec(true);
      return;
    }
    o.homme.visible = silhouette;
    /* Au milieu du passage, un pas en retrait de la face avant : dans le plan
       de l'arche, la perspective ne fausse pas la seule comparaison qui compte. */
    o.homme.position.set(-Math.min(0.6, largeurM / 8), 0, 0);
    const dimensions = { largeurM, hauteurM, profondeurM, longueurPiedsM, diametreHorizontalM, montantDroite };
    changerLignes(lignesCotesArche(dimensions, {
      largeur: formatCote(largeurM),
      hauteur: formatCote(hauteurM),
      diametre: `Ø ${formatCote(profondeurM)}`,
      diametreHorizontal: diametreHorizontalM ? `Ø ${formatCote(diametreHorizontalM)}` : undefined,
      pieds: longueurPiedsM ? formatCote(longueurPiedsM) : undefined,
    }, face));
    o.cadrer(dimensions, face);
  }, [pret, largeurM, hauteurM, profondeurM, longueurPiedsM, diametreHorizontalM, montantDroite, silhouette, face, formatCote, changerLignes]);

  /* ── L'habillage : la teinte et les deux faces ──────────────────────── */
  const cleAvant = visuelAvant ? cleVisuelPose(visuelAvant) : "";
  const cleArriere = visuelArriere ? cleVisuelPose(visuelArriere) : "";
  useEffect(() => {
    const o = outils.current;
    if (!pret || !o) return;
    const hex = hexDeTeinte(teinte);
    const cotes: CotesArche = { forme, anglesDroits, largeurCm: largeurM * 100, hauteurCm: hauteurM * 100, profondeurCm: profondeurM * 100 };
    o.flanc.color.set(hex);
    let vivant = true;

    const habiller = (mat: THREE.MeshStandardMaterial, pose: VisuelPose | null, miroir: boolean) => {
      if (!pose) {
        mat.map?.dispose();
        mat.map = null;
        mat.color.set(hex);
        mat.needsUpdate = true;
        return;
      }
      /* La teinte ENTOURE le visuel dans le canevas : la matière reste
         blanche, sinon three.js multiplie les deux et voile l'image. Jusqu'à
         ce que l'image soit prête, la face garde la teinte seule. */
      chargerImage(pose.url)
        .then((img) => {
          if (!vivant) return;
          const tex = new THREE.CanvasTexture(composerFaceArche(img, pose, cotes, hex));
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = o.anisotropie;
          /* La face arrière lit la grille en miroir (`uv1`) : vue de derrière,
             la gauche est à droite, et le texte se lirait à l'envers. */
          if (miroir) tex.channel = 1;
          mat.map?.dispose();
          mat.map = tex;
          mat.color.set(0xffffff);
          mat.needsUpdate = true;
        })
        .catch(() => {
          /* Image illisible : la face reste unie plutôt que d'arrêter la scène. */
          if (!vivant) return;
          mat.map?.dispose();
          mat.map = null;
          mat.color.set(hex);
          mat.needsUpdate = true;
        });
    };
    habiller(o.avant, visuelAvant, false);
    habiller(o.arriere, visuelArriere, true);
    return () => { vivant = false; };
    // Les poses se résument à leur clé d'identité (`cleVisuelPose`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pret, teinte, cleAvant, cleArriere, forme, anglesDroits, largeurM, hauteurM, profondeurM]);

  return (
    /* Le fond du studio est peint ICI, par la scène : il ne suit pas le thème. */
    <div ref={hote} className="relative w-full h-full" style={{ backgroundColor: FOND_SCENE }}>
      {modelisee && (
        <OutilsVue hote={hote} cotes={pret && !echec && !sansWebgl && disponibles ? canevas : undefined} cotesParDefaut={cotesParDefaut} capture={() => captureInterne.current?.() ?? null} libelles={libellesOutils} />
      )}
      {sansWebgl && <SansWebgl label={labelSansWebgl} />}
      {!pret && !echec && !sansWebgl && labelChargement && (
        <span className="absolute inset-0 flex items-center justify-center text-sm text-[#2E4A5E]/70">
          {labelChargement}
        </span>
      )}
      {echec && (labelEchec || labelReessayer) && (
        <span className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center text-sm text-[#2E4A5E]/70">
          {labelEchec}
          {modelisee && labelReessayer && (
            <button
              type="button"
              onClick={() => setEssai((n) => n + 1)}
              className="rounded-lg border border-[#2E4A5E]/30 bg-white/70 px-3 py-1.5 text-[#2E4A5E] transition-colors hover:bg-[#2E4A5E]/10"
            >
              {labelReessayer}
            </button>
          )}
        </span>
      )}
    </div>
  );
}
