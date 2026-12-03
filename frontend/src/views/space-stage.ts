import * as T from "three";
import { names, positions } from "../lib/geometry";
import { lightJourney } from "./orbit-light";
export interface SceneState {
  date?: string;
  selected: number;
  focus: boolean;
  elapsed: number;
  yaw: number;
  tilt: number;
  zoom: number;
  grid: boolean;
}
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
const vertex = `varying vec2 st; varying vec3 n; varying vec3 eye; void main(){st=uv;vec4 p=modelViewMatrix*vec4(position,1.);eye=normalize(-p.xyz);n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*p;}`;
function corona(radius: number) {
  return new T.Mesh(
    new T.SphereGeometry(radius, 72, 48),
    new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: `varying vec2 st;varying vec3 n;varying vec3 eye;void main(){float limb=pow(1.-abs(dot(normalize(n),normalize(eye))),2.2);float stream=.72+.28*sin(st.x*150.+8.*sin(st.y*37.));gl_FragColor=vec4(1.,.32,.035,limb*stream*.72);}`,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
}
export interface SpaceStage {
  update(state: SceneState): void;
  dispose(): void;
}
export function mountSpace(
  host: HTMLDivElement,
  initial: SceneState,
  onFail: () => void,
): SpaceStage {
  const canvas = document.createElement("canvas"),
    gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) throw Error("No WebGL2");
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  host.append(canvas);
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(37, 1, 0.05, 160),
    archive = !initial.date;
  let state = initial,
    pending = 0,
    visible = false,
    alive = true,
    frames = 0;
  const disposables: T.Texture[] = [],
    labels: { node: HTMLSpanElement; point: T.Vector3; i: number }[] = [],
    planets: T.Mesh[] = [];
  const request = () => {
    if (alive && visible && !document.hidden && !pending)
      pending = requestAnimationFrame(render);
  };
  const group = new T.Group();
  scene.add(group);
  let grid: T.LineSegments | undefined, wave: T.Mesh | undefined;
  let arrivals: number[] = [];
  let auPerSecond=0;
  if (archive) {
    const texture = new T.TextureLoader().load(
      "/archive/img/svs-3851.webp",
      () => {
        canvas.dataset.texture = "loaded";
        request();
      },
      undefined,
      () => {
        if (alive) onFail();
      },
    );
    texture.colorSpace = T.SRGBColorSpace;
    disposables.push(texture);
    group.add(
      new T.Mesh(
        new T.SphereGeometry(1, 96, 64),
        new T.MeshBasicMaterial({ map: texture }),
      ),
      corona(1.035),
    );
    grid = new T.LineSegments(
      new T.WireframeGeometry(new T.SphereGeometry(1.007, 24, 12)),
      new T.LineBasicMaterial({
        color: 0xffefcc,
        transparent: true,
        opacity: 0.23,
      }),
    );
    group.add(grid);
  } else {
    const p = positions(initial.date!)!;
    arrivals = p.map(
      (_, i) =>
        lightJourney(p, i).stops.find((s) => s.name === names[i])!.seconds,
    );
    auPerSecond=p[2].distance/arrivals[2];
    group.add(
      new T.Mesh(
        new T.SphereGeometry(0.54, 64, 40),
        new T.ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: `varying vec2 st;varying vec3 n;varying vec3 eye;void main(){float a=st.x*6.283,b=st.y*3.142;float plasma=sin(46.*a+11.*sin(9.*b+sin(5.*a)))*sin(53.*b+6.*cos(13.*a));float grain=.5+.5*plasma;float limb=pow(max(dot(normalize(n),normalize(eye)),0.),.35);gl_FragColor=vec4(mix(vec3(1.,.28,.035),vec3(1.,.87,.43),grain*limb),1.);}`,
        }),
      ),
      corona(0.56),
    );
    p.forEach(({ xyz }, i) => {
      const real = new T.Vector3().fromArray(xyz),
        point = project(real);
      group.add(
        new T.LineLoop(
          new T.BufferGeometry().setFromPoints(orbit(initial.date!, i, real)),
          new T.LineBasicMaterial({
            color: i === initial.selected ? 0xab7640 : 0x504235,
          }),
        ),
      );
      const material = new T.ShaderMaterial({
        uniforms: {
          tint: { value: new T.Color(colors[i]) },
          kind: { value: i },
          sun: { value: point.clone().normalize().negate() },
        },
        vertexShader: `varying vec2 st;varying vec3 normalW;void main(){st=uv;normalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 st;varying vec3 normalW;uniform vec3 tint;uniform int kind;uniform vec3 sun;void main(){float a=st.x*6.283,b=st.y*3.142;float field=sin(a*5.+2.*sin(3.*b))*cos(11.*b+sin(8.*a));vec3 base=tint;if(kind==2)base=mix(tint,vec3(.18,.43,.21),smoothstep(.03,.18,field));else if(kind==4||kind==5)base*=.82+.28*cos(32.*b+sin(4.*a+b))+.1*field;else if(kind==3)base=mix(tint,vec3(.82,.71,.62),smoothstep(.42,.47,abs(st.y-.5))) * (.88+.2*field);else if(kind==1)base*=.94+.19*sin(18.*b+3.*sin(a));else if(kind==0)base*=.78+.31*cos(25.*a+8.*sin(11.*b));else if(kind==7)base*=.92+.17*sin(14.*b+field);else base*=.93+.07*cos(5.*b);gl_FragColor=vec4(base*(.2+.9*max(dot(normalize(normalW),sun),0.)),1.);\n#include <colorspace_fragment>\n}`,
      });
      const mesh = new T.Mesh(new T.SphereGeometry(sizes[i], 40, 28), material);
      mesh.position.copy(point);
      group.add(mesh);
      planets.push(mesh);
      if (i === 5) {
        const ring = new T.Mesh(
          new T.RingGeometry(0.72, 1.12, 80),
          new T.MeshBasicMaterial({
            color: 0xdbc092,
            side: T.DoubleSide,
            transparent: true,
            opacity: 0.65,
          }),
        );
        ring.rotation.x = 1.13;
        mesh.add(ring);
      }
      const node = document.createElement("span");
      node.className = "planet-label";
      node.textContent = names[i];
      host.append(node);
      labels.push({ node, point, i });
    });
    wave = new T.Mesh(
      new T.SphereGeometry(1, 64, 40),
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: `varying vec3 n;varying vec3 eye;void main(){float f=pow(1.-abs(dot(normalize(n),normalize(eye))),3.);gl_FragColor=vec4(1.,.65,.19,.05+.55*f);}`,
        transparent: true,
        depthWrite: false,
      }),
    );
    scene.add(wave);
  }
  labels.sort(
    (a, b) =>
      Number(b.i === initial.selected) - Number(a.i === initial.selected),
  );
  const target = new T.Vector3(),
    projected = new T.Vector3(),
    usedX = new Float32Array(8),
    usedY = new Float32Array(8);
  function render() {
    pending = 0;
    if (!alive || !visible || document.hidden) return;
    if (archive && !canvas.dataset.texture) return;
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    if (
      canvas.width !== Math.floor(w * renderer.getPixelRatio()) ||
      canvas.height !== Math.floor(h * renderer.getPixelRatio())
    )
      renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (archive) {
      camera.position.set(0, 0, 3.4);
      group.rotation.y = state.yaw;
      grid!.visible = state.grid;
    } else {
      target.set(0, 0, 0);
      if (state.focus)
        target.copy(planets[state.selected].position).multiplyScalar(0.63);
      const r =
        ((state.focus
          ? Math.max(13, planets[state.selected].position.length() * 1.8)
          : 55) *
          Math.max(1, 1 / camera.aspect)) /
        state.zoom;
      camera.position
        .set(
          Math.sin(state.yaw) * Math.cos(state.tilt) * r,
          Math.sin(state.tilt) * r,
          Math.cos(state.yaw) * Math.cos(state.tilt) * r,
        )
        .add(target);
      camera.lookAt(target);
      wave!.visible = state.elapsed > 0;
      wave!.scale.setScalar(
        compress(state.elapsed * auPerSecond),
      );
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    let count = 0;
    for (const { node, point, i } of labels) {
      const q = projected.copy(point).project(camera);
      const x = ((q.x + 1) * w) / 2 + 7;
      let y = ((1 - q.y) * h) / 2 - 17;
      node.hidden =
        q.z > 1 || q.z < -1 || x < 0 || x > w - 45 || y < 0 || y > h - 18;
      if (!node.hidden) {
        for (let j = 0; j < count; j++) {
          if (Math.abs(usedX[j] - x) < 50 && Math.abs(usedY[j] - y) < 15) {
            y += 15;
            j = -1;
          }
        }
        usedX[count] = x;
        usedY[count++] = y;
        node.style.transform = `translate(${x}px,${y}px)`;
      }
      node.dataset.selected = String(i === state.selected);
      node.dataset.hit = String(state.elapsed >= arrivals[i]);
    }
    if (!frames) host.dataset.ready = "";
    canvas.dataset.frame = String(++frames);
  }
  const resize = new ResizeObserver(request),
    intersection = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      request();
    });
  resize.observe(host);
  intersection.observe(host);
  document.addEventListener("visibilitychange", request);
  const lost = (e: Event) => {
    e.preventDefault();
    delete host.dataset.ready;
    delete canvas.dataset.frame;
    onFail();
  };
  canvas.addEventListener("webglcontextlost", lost);
  return {
    update(s: SceneState) {
      state = s;
      request();
    },
    dispose() {
      alive = false;
      cancelAnimationFrame(pending);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", request);
      canvas.removeEventListener("webglcontextlost", lost);
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Line) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) m.dispose();
        }
      });
      disposables.forEach((t) => t.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      delete host.dataset.ready;
      for (const { node } of labels) node.remove();
    },
  };
}
