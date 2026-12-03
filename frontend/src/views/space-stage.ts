import * as T from "three";
import { names, positions } from "../lib/geometry";
import { lightJourney } from "./orbit-light";
import { CameraFlight } from "../scene/cameraController";
import { compress, project, colors, sizes, orbit } from "../scene/orbitalGeometry";
import { vertex, corona } from "../scene/solarMaterials";
import { PlanetLabels } from "../scene/planetLabels";
export interface SceneState {
  date?: string;
  selected: number;
  focus: boolean;
  elapsed: number;
  yaw: number;
  tilt: number;
  zoom: number;
  grid: boolean;
  paths?: boolean;
  labels?: boolean;
  archiveTurn?: boolean;
}
export interface SpaceStage {
  update(state: SceneState): void;
  interrupt(): void;
  resetCamera(): void;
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
    labels = new PlanetLabels(),
    paths: T.LineLoop<T.BufferGeometry,T.LineBasicMaterial>[] = [],
    pulseStart = new Float64Array(8).fill(-Infinity),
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
      corona(0.61),
    );
    p.forEach(({ xyz }, i) => {
      const real = new T.Vector3().fromArray(xyz),
        point = project(real);
      const path = new T.LineLoop(
        new T.BufferGeometry().setFromPoints(orbit(initial.date!, i, real)),
        new T.LineBasicMaterial({
          color: i === initial.selected ? 0xf59e0b : 0x858895,
          transparent: true,
          opacity: 0.34,
        }),
      );
      paths.push(path);
      group.add(path);
      const material = new T.ShaderMaterial({
        uniforms: {
          tint: { value: new T.Color(colors[i]) },
          kind: { value: i },
          sun: { value: point.clone().normalize().negate() },
          pulse: { value: 0 },
        },
        vertexShader: `varying vec2 st;varying vec3 normalW;void main(){st=uv;normalW=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 st;varying vec3 normalW;uniform vec3 tint;uniform int kind;uniform vec3 sun;uniform float pulse;void main(){float a=st.x*6.283,b=st.y*3.142;float field=sin(a*5.+2.*sin(3.*b))*cos(11.*b+sin(8.*a));vec3 base=tint;if(kind==2)base=mix(tint,vec3(.18,.43,.21),smoothstep(.03,.18,field));else if(kind==4||kind==5)base*=.82+.28*cos(32.*b+sin(4.*a+b))+.1*field;else if(kind==3)base=mix(tint,vec3(.82,.71,.62),smoothstep(.42,.47,abs(st.y-.5))) * (.88+.2*field);else if(kind==1)base*=.94+.19*sin(18.*b+3.*sin(a));else if(kind==0)base*=.78+.31*cos(25.*a+8.*sin(11.*b));else if(kind==7)base*=.92+.17*sin(14.*b+field);else base*=.93+.07*cos(5.*b);gl_FragColor=vec4(mix(base*(.2+.9*max(dot(normalize(normalW),sun),0.)),vec3(1.,.68,.24),pulse),1.);\n#include <colorspace_fragment>\n}`,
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
      labels.add(host,names[i],mesh.position,i);
    });
    wave = new T.Mesh(
      new T.SphereGeometry(1, 64, 40),
      new T.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: `varying vec3 n;varying vec3 eye;void main(){float edge=abs(dot(normalize(n),normalize(eye)));gl_FragColor=vec4(1.,.68,.22,1.-smoothstep(.03,.18,edge));}`,
        transparent: true,
        depthWrite: false,
      }),
    );
    scene.add(wave);
  }
  labels.order(initial.selected);
  const flight = new CameraFlight(), destination = new T.Vector3();
  const heldTarget = new T.Vector3();
  let held = false, yawOffset = 0, tiltOffset = 0, radiusFactor = 1;
  let archiveStart = -Infinity, archiveFrom = 0, archiveDelta = 0;
  const target = new T.Vector3();
  function render(time: number) {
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
      const t = Math.min(1, (time - archiveStart) / 300);
      group.rotation.y = t < 1 ? archiveFrom + archiveDelta*t*t*(3-2*t) : state.yaw + yawOffset;
      if (t < 1) request();
      grid!.visible = state.grid;
    } else {
      target.set(0, 0, 0);
      if (state.focus)
        target.copy(planets[state.selected].position).multiplyScalar(0.63);
      if (held) target.copy(heldTarget);
      const r = radiusFactor *
        ((state.focus
          ? Math.max(13, planets[state.selected].position.length() * 1.8)
          : 55) *
          Math.max(1, 1 / camera.aspect)) /
        state.zoom;
      const yaw = state.yaw + yawOffset, tilt = Math.max(-1.5, Math.min(1.5, state.tilt + tiltOffset));
      destination.set(Math.sin(yaw)*Math.cos(tilt)*r, Math.sin(tilt)*r, Math.cos(yaw)*Math.cos(tilt)*r)
        .add(target);
      flight.sample(time, destination, target);
      camera.position.copy(flight.position);
      camera.lookAt(flight.target);
      canvas.dataset.camera = flight.active ? "flying" : "idle";
      if (flight.active) request();
      for (let i=0; i<planets.length; i++) {
        paths[i].visible = state.paths !== false;
        const glow = Math.max(0, 1-(time-pulseStart[i])/520);
        (planets[i].material as T.ShaderMaterial).uniforms.pulse.value = glow;
        if (glow > 0) request();
      }
      wave!.visible = state.elapsed > 0;
      wave!.scale.setScalar(
        compress(state.elapsed * auPerSecond),
      );
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    labels.render(camera,w,h,state.selected,state.elapsed,arrivals,state.labels !== false);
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
      const now = performance.now();
      if (s.date && s.date !== state.date) {
        const p = positions(s.date)!;
        p.forEach(({xyz},i) => {
          const real = new T.Vector3().fromArray(xyz);
          planets[i].position.copy(project(real));
          const material = planets[i].material as T.ShaderMaterial;
          material.uniforms.sun.value.copy(planets[i].position).normalize().negate();
          paths[i].geometry.setFromPoints(orbit(s.date!,i,real));
          paths[i].geometry.computeBoundingSphere();
          arrivals[i] = lightJourney(p,i).stops.find(stop => stop.name === names[i])!.seconds;
        });
        pulseStart.fill(-Infinity);
      }
      if (!archive && s.selected !== state.selected) {
        paths[state.selected].material.color.setHex(0x858895);
        paths[s.selected].material.color.setHex(0xf59e0b);
      }
      if (s.date !== state.date || s.selected !== state.selected || s.focus !== state.focus) {
        held = false; yawOffset = tiltOffset = 0; radiusFactor = 1;
        if (frames) flight.begin(now);
        labels.order(s.selected);
      }
      if (archive && s.yaw !== state.yaw) {
        archiveFrom = group.rotation.y;
        archiveDelta = Math.atan2(Math.sin(s.yaw-archiveFrom),Math.cos(s.yaw-archiveFrom));
        archiveStart = s.archiveTurn ? now : -Infinity;
        if (s.archiveTurn) yawOffset = 0;
      }
      if (s.elapsed < state.elapsed) pulseStart.fill(-Infinity);
      for (let i=0;i<arrivals.length;i++) {
        if ((i===2 || i===s.selected) && state.elapsed < arrivals[i] && s.elapsed >= arrivals[i])
          pulseStart[i] = now;
      }
      state = s;
      request();
    },
    resetCamera() {
      held = false; yawOffset = tiltOffset = 0; radiusFactor = 1;
      flight.cancel();
      request();
    },
    interrupt() {
      if (archive && performance.now()-archiveStart < 300) {
        yawOffset = group.rotation.y - state.yaw;
        archiveStart = -Infinity;
      }
      if (!flight.active) return;
      flight.cancel();
      held = true;
      heldTarget.copy(flight.target);
      const offset = destination.copy(flight.position).sub(flight.target);
      const radius = offset.length();
      yawOffset = Math.atan2(offset.x, offset.z) - state.yaw;
      tiltOffset = Math.asin(offset.y / radius) - state.tilt;
      radiusFactor = radius * state.zoom /
        ((state.focus ? Math.max(13, planets[state.selected].position.length()*1.8) : 55) * Math.max(1,1/camera.aspect));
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
      labels.dispose();
    },
  };
}
