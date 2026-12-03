import * as T from 'three';
import { positions } from '../lib/geometry';

export { project, colors, sizes, orbit };
export const compress = (r: number) => 4 * Math.log1p(2 * r);
const project = (v: T.Vector3) =>
  new T.Vector3(v.x, v.z, -v.y).multiplyScalar(
    compress(v.length()) / v.length(),
  );
const colors = [
  "#b9aaa0",
  "#f8c891",
  "#56a9ed",
  "#ee7444",
  "#e8ae7f",
  "#e7cc9a",
  "#8bdddb",
  "#4478ca",
];
const sizes = [0.18, 0.27, 0.3, 0.23, 0.67, 0.56, 0.41, 0.4];
// Recover the focus-centred conic 1/r = A + B cos(theta) + C sin(theta)
// from three separated JPL samples. The plane and one sample are anchored at the displayed date.
function orbit(day: string, i: number, body: T.Vector3) {
  const t = Date.parse(day),
    dir = t > Date.UTC(2026, 11, 31) ? -1 : 1,
    days = [14, 35, 60, 110, 330, 350, 350, 350][i];
  const sample = (n: number) =>
    new T.Vector3().fromArray(
      positions(
        new Date(t + dir * n * days * 864e5).toISOString().slice(0, 10),
      )![i].xyz,
    );
  const b = sample(1),
    c = sample(2),
    u = body.clone().normalize(),
    v = new T.Vector3().crossVectors(body, b).normalize().cross(u);
  const row = (s: T.Vector3) => [
    1,
    s.dot(u) / s.length(),
    s.dot(v) / s.length(),
  ];
  const m = new T.Matrix3()
    .fromArray([...row(body), ...row(b), ...row(c)])
    .transpose();
  const k = new T.Vector3(
    1 / body.length(),
    1 / b.length(),
    1 / c.length(),
  ).applyMatrix3(m.invert());
  return Array.from({ length: 192 }, (_, j) => {
    const a = (j * Math.PI) / 96,
      x = Math.cos(a),
      y = Math.sin(a);
    return project(
      u
        .clone()
        .multiplyScalar(x)
        .addScaledVector(v, y)
        .multiplyScalar(1 / (k.x + k.y * x + k.z * y)),
    );
  });
}
