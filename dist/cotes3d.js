import { useCallback, useRef, useState } from "react";
import { Matrix4, Vector3 } from "three";
export function ligneCote(debut, fin, texte, deplacement = [0, 0, 0]) {
    const origine = new Vector3(...deplacement);
    return { debut: new Vector3(...debut), fin: new Vector3(...fin), texte, deplacement: origine };
}
export function formatCote3d(metres) {
    const lang = typeof document === "undefined" ? "" : document.documentElement.lang;
    const langue = /^[a-z]{2}(?:-[a-z]{2})?$/i.test(lang) ? lang : "fr";
    const enCentimetres = metres < 1;
    return new Intl.NumberFormat(langue, { style: "unit", unit: enCentimetres ? "centimeter" : "meter", maximumFractionDigits: enCentimetres ? 0 : 2 })
        .format(enCentimetres ? metres * 100 : metres);
}
/** Encombrement de la maquette, sans sol, éclairage ni silhouette. */
export function lignesEncombrement({ min, max }) {
    const dx = max.x - min.x;
    const dy = max.y - min.y;
    const dz = max.z - min.z;
    if (!(dx > 0 && dy > 0 && dz > 0))
        return [];
    const marge = Math.max(dx, dy, dz) * 0.06;
    return [
        ligneCote([min.x, min.y, min.z], [max.x, min.y, min.z], formatCote3d(dx), [0, -marge, 0]),
        ligneCote([max.x, min.y, min.z], [max.x, max.y, min.z], formatCote3d(dy), [marge, 0, 0]),
        ligneCote([min.x, min.y, min.z], [min.x, min.y, max.z], formatCote3d(dz), [-marge, 0, 0]),
    ];
}
export function useCotes3d() {
    const canevas = useRef(null);
    const lignes = useRef([]);
    const [disponibles, setDisponibles] = useState(false);
    const changerLignes = useCallback((suite) => {
        const avant = lignes.current.length > 0;
        lignes.current = suite;
        const apres = suite.length > 0;
        if (avant !== apres)
            setDisponibles(apres);
    }, []);
    const projection = useRef(new Matrix4());
    const dernier = useRef(null);
    const projeter = useCallback((cam) => {
        const el = canevas.current;
        if (!el)
            return;
        const largeur = el.clientWidth;
        const hauteur = el.clientHeight;
        if (!(largeur && hauteur))
            return;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        const pixelsX = Math.round(largeur * ratio);
        const pixelsY = Math.round(hauteur * ratio);
        const redimensionne = el.width !== pixelsX || el.height !== pixelsY;
        const matrice = projection.current.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        const precedent = dernier.current;
        if (!redimensionne && precedent?.canvas === el && precedent.lignes === lignes.current && precedent.matrice.equals(matrice))
            return;
        if (el.width !== pixelsX)
            el.width = pixelsX;
        if (el.height !== pixelsY)
            el.height = pixelsY;
        const ctx = el.getContext("2d");
        if (!ctx)
            return;
        if (precedent?.canvas !== el || precedent.lignes !== lignes.current) {
            el.setAttribute("aria-label", lignes.current.map(({ texte }) => texte).join(", "));
        }
        const memorisee = precedent?.matrice ?? new Matrix4();
        dernier.current = { canvas: el, lignes: lignes.current, matrice: memorisee.copy(matrice) };
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, largeur, hauteur);
        ctx.font = "600 13px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        const point = (p, decalage) => {
            const v = p.clone();
            if (decalage)
                v.add(decalage);
            v.applyMatrix4(matrice);
            return { x: (v.x + 1) * largeur / 2, y: (1 - v.y) * hauteur / 2, visible: v.z >= -1 && v.z <= 1 };
        };
        for (const { debut, fin, texte, deplacement } of lignes.current) {
            const a = point(debut, deplacement);
            const b = point(fin, deplacement);
            if (!a.visible || !b.visible)
                continue;
            const longueur = Math.hypot(b.x - a.x, b.y - a.y);
            if (longueur < 8)
                continue; // le segment est presque dans l’axe de la caméra
            const da = point(debut);
            const db = point(fin);
            const nx = (a.y - b.y) / longueur * 4;
            const ny = (b.x - a.x) / longueur * 4;
            ctx.beginPath();
            ctx.moveTo(da.x, da.y);
            ctx.lineTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(db.x, db.y);
            ctx.moveTo(a.x - nx, a.y - ny);
            ctx.lineTo(a.x + nx, a.y + ny);
            ctx.moveTo(b.x - nx, b.y - ny);
            ctx.lineTo(b.x + nx, b.y + ny);
            ctx.lineWidth = 3.5;
            ctx.strokeStyle = "#fff";
            ctx.stroke();
            ctx.lineWidth = 1.3;
            ctx.strokeStyle = "#244358";
            ctx.stroke();
            const x = (a.x + b.x) / 2;
            const y = (a.y + b.y) / 2;
            const largeurEtiquette = ctx.measureText(texte).width + 12;
            ctx.beginPath();
            ctx.roundRect(x - largeurEtiquette / 2, y - 10, largeurEtiquette, 20, 4);
            ctx.fillStyle = "#fff";
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#244358";
            ctx.fillText(texte, x, y);
        }
    }, []);
    return { canevas, disponibles, changerLignes, projeter };
}
