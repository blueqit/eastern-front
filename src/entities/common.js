// Shared helpers for entities (procedural soldier geometry, ray tests, yaw).
import * as THREE from 'three';
import { TAU } from '../rng.js';

const PI = Math.PI;

// ------------------------------------------------------------------ shared geometry
const G = {};
function geo() {
  if (G.ready) return G;
  G.torso = new THREE.BoxGeometry(0.42, 0.62, 0.25);
  G.pelvis = new THREE.BoxGeometry(0.36, 0.2, 0.23);
  G.head = new THREE.SphereGeometry(0.135, 8, 7);
  G.helmet = new THREE.SphereGeometry(0.175, 9, 6, 0, TAU, 0, PI * 0.56);
  G.arm = new THREE.BoxGeometry(0.11, 0.58, 0.115);
  G.arm.translate(0, -0.29, 0);
  G.leg = new THREE.BoxGeometry(0.155, 0.82, 0.175);
  G.leg.translate(0, -0.41, 0);
  G.boot = new THREE.BoxGeometry(0.17, 0.16, 0.27);
  G.belt = new THREE.BoxGeometry(0.4, 0.075, 0.27);
  G.pack = new THREE.BoxGeometry(0.32, 0.36, 0.17);
  G.stock = new THREE.BoxGeometry(0.05, 0.075, 0.5);
  G.barrel = new THREE.CylinderGeometry(0.013, 0.016, 0.6, 7);
  G.barrel.rotateX(PI / 2);
  G.mag = new THREE.BoxGeometry(0.03, 0.17, 0.045);
  G.ready = true;
  return G;
}

function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c2 = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - c2;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = -b - sq;
  if (t1 > 0.02) return t1;
  const t2 = -b + sq;
  return t2 > 0.02 ? 0.02 : -1;
}
function yawTo(dx, dz) {
  return Math.atan2(-dx, -dz);
}

export { PI, geo, raySphere, yawTo };
