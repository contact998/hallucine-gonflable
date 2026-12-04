import { Vector3, type Box3, type Camera } from "three";
type Point = [number, number, number];
export declare function ligneCote(debut: Point, fin: Point, texte: string, deplacement?: Point): {
    debut: Vector3;
    fin: Vector3;
    texte: string;
    deplacement: Vector3;
};
export type LigneCote = ReturnType<typeof ligneCote>;
export declare function formatCote3d(metres: number): string;
/** Encombrement de la maquette, sans sol, éclairage ni silhouette. */
export declare function lignesEncombrement({ min, max }: Box3): LigneCote[];
export declare function useCotes3d(): {
    canevas: import("react").RefObject<HTMLCanvasElement | null>;
    lignes: import("react").RefObject<{
        debut: Vector3;
        fin: Vector3;
        texte: string;
        deplacement: Vector3;
    }[]>;
    projeter: (cam: Camera) => void;
};
export {};
