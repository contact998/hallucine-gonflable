import { type GammeArche3D } from "./arche.js";
import { type VisuelPose } from "./pose.js";
import { type LibellesOutils } from "./OutilsVue.js";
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
export default function ArcheViewer({ forme, largeurM, hauteurM, profondeurM, longueurPiedsM, anglesDroits, diametreHorizontalM, montantDroite, teinte, visuelAvant, visuelArriere, face, silhouette, captureRef, labelChargement, labelEchec, labelReessayer, labelSansWebgl, libellesOutils, formatCote, cotesParDefaut, }: Props): import("react").JSX.Element;
export {};
