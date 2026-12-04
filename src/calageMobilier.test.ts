import { expect, it } from "vitest";
import { Box3, BoxGeometry, Group, Mesh, Vector3 } from "three";
import { calerMobilierAuCatalogue } from "./calageMobilier.js";

it("cale les axes du fauteuil après son quart de tour et pose le dessous au sol", () => {
  const corps = new Mesh(new BoxGeometry(910, 1120, 850));
  corps.rotation.z = -Math.PI / 2;
  corps.position.set(45, 70, 5);
  const cotes = { largeurCm: 100, profondeurCm: 80, hauteurCm: 85 };
  const repere = calerMobilierAuCatalogue(corps, cotes);
  const boite = new Box3().setFromObject(repere, true);
  expect(boite.getSize(new Vector3()).toArray()).toEqual([1000, 800, 850]);
  expect(boite.getCenter(new Vector3()).x).toBeCloseTo(0);
  expect(boite.getCenter(new Vector3()).y).toBeCloseTo(0);
  expect(boite.min.z).toBeCloseTo(0);
  const pose = new Group().add(repere);
  pose.rotation.z = Math.PI / 2;
  const coteTournee = new Box3().setFromObject(pose, true).getSize(new Vector3());
  expect(coteTournee.x).toBeCloseTo(800);
  expect(coteTournee.y).toBeCloseTo(1000);
});

it("garde le gabarit quand les cotes catalogue manquent ou sont invalides", () => {
  const corps = new Mesh(new BoxGeometry(910, 1120, 850));
  expect(calerMobilierAuCatalogue(corps)).toBe(corps);
  expect(calerMobilierAuCatalogue(corps, { largeurCm: 0, profondeurCm: 80, hauteurCm: 85 })).toBe(corps);
});
