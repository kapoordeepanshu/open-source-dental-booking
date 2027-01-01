import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshPhysicalMaterial,
  PCFShadowMap, PerspectiveCamera, PMREMGenerator, Quaternion, Scene, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ToothArea } from "@/lib/types";

// The 3D teeth on the home page. This file only knows how to draw a given
// state; the scroll and click animation lives in components/mouth-stage.tsx.

type Shape = "molar" | "crown" | "incisor" | "canine" | "gum";
type Header = {
  scale: number;
  teeth: { shape: Shape; position: number; side: number; x: number; z: number; turn: number; size: [number, number, number] }[];
  parts: Record<Shape, { vertices: number; triangles: number; position: number; normal: number; index: number }>;
};

const ENAMEL = new Color("#fffaf0");
const LIT = new Color("#ff9d00");

/** Which teeth a treatment is usually about, counted from the middle of the mouth. */
const AREAS: Record<ToothArea, (position: number, side: number) => boolean> = {
  all: () => false,
  front: (position) => position <= 3,
  back: (position) => position === 6,
  wisdom: (position) => position === 7,
  single: (position, side) => position === 6 && side === 1,
};
/** How far to turn the jaw so those teeth face the visitor. */
const TURN: Record<ToothArea, number> = { all: -0.42, front: -0.12, back: -0.5, wisdom: -0.62, single: -0.72 };

function read(data: ArrayBuffer) {
  const length = new DataView(data).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length))) as Header;
  const start = 4 + length;
  const shapes = {} as Record<Shape, BufferGeometry>;
  for (const [name, part] of Object.entries(header.parts) as [Shape, Header["parts"][Shape]][]) {
    const position = Float32Array.from(new Int16Array(data, start + part.position, part.vertices * 3), (v) => (v / 32767) * header.scale);
    const colour = new Float32Array(part.vertices * 3).fill(1);
    if (name === "molar") {
      // Roots are a little more yellow than enamel.
      for (let i = 0; i < part.vertices; i++) {
        const root = MathUtils.smoothstep(-position[i * 3 + 1], -0.15, 0.7);
        colour[i * 3 + 1] = 1 - 0.07 * root;
        colour[i * 3 + 2] = 1 - 0.22 * root;
      }
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(position, 3));
    shape.setAttribute("normal", new BufferAttribute(new Int8Array(data, start + part.normal, part.vertices * 3), 3, true));
    shape.setAttribute("color", new BufferAttribute(colour, 3));
    shape.setIndex(new BufferAttribute(new Uint16Array(data, start + part.index, part.triangles * 3), 1));
    shapes[name] = shape;
  }
  return { header, shapes };
}

export type Mouth = ReturnType<typeof createMouth>;

export function createMouth(canvas: HTMLCanvasElement, data: ArrayBuffer, options: { keep?: boolean } = {}) {
  // Without a real graphics card this throws, and the page keeps its picture.
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, failIfMajorPerformanceCaveat: !options.keep, preserveDrawingBuffer: options.keep });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.86;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const studio = new PMREMGenerator(renderer);
  scene.environment = studio.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.5;
  studio.dispose();
  const key = new DirectionalLight("#fff6e8", 2.1);
  key.position.set(-4, 8, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 22 });
  key.shadow.normalBias = 0.04;
  key.shadow.radius = 5;
  const rim = new DirectionalLight("#a9bdff", 1.6);
  rim.position.set(6, 2, -4);
  scene.add(key, rim, new HemisphereLight("#ffffff", "#8fa4ee", 0.55));

  const camera = new PerspectiveCamera(26, 1, 1, 60);
  const { header, shapes } = read(data);
  const enamel = () => new MeshPhysicalMaterial({ color: ENAMEL, vertexColors: true, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.16 });

  const jaw = new Group();
  const gum = new Mesh(shapes.gum, new MeshPhysicalMaterial({ color: "#d9575c", roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3 }));
  gum.castShadow = gum.receiveShadow = true;
  jaw.add(gum);
  const teeth = header.teeth.map((t) => {
    const star = t.position === 6 && t.side === 1;
    const mesh = new Mesh(shapes[star ? "molar" : t.shape], enamel());
    mesh.castShadow = mesh.receiveShadow = true;
    const home = { position: new Vector3(t.x, 0.06, t.z), turn: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t.turn), size: new Vector3(...t.size) };
    mesh.position.copy(home.position);
    mesh.quaternion.copy(home.turn);
    mesh.scale.copy(home.size);
    (star ? scene : jaw).add(mesh);
    return { ...t, mesh, home, star, lit: 0, pop: 0 };
  });
  scene.add(jaw);
  const star = teeth.find((t) => t.star)!;

  /** What the animation changes. `seated` runs from 0, the loose tooth, to 1, in its place. */
  const state = { seated: 0, rise: 0, spin: 0, turn: TURN.all, tiltX: 0, tiltY: 0, float: 0 };
  const from = { position: new Vector3(), turn: new Quaternion(), size: new Vector3() };
  const to = { position: new Vector3(), turn: new Quaternion(), size: new Vector3() };
  const [yaw, pitch, roll] = [new Quaternion(), new Quaternion(), new Quaternion()];
  const [X, Y, Z] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
  const colour = new Color();

  function render() {
    jaw.position.set(0, MathUtils.lerp(-12, 0.15, state.rise), -0.3);
    jaw.rotation.set(state.tiltX * 0.25, state.turn + state.tiltY * 0.4 - (1 - state.rise) * 1.1, 0);
    jaw.updateMatrixWorld();

    from.position.set(0.1, 0.75 + state.float * 0.1, 1);
    yaw.setFromAxisAngle(Y, 0.55 + state.tiltY + state.spin);
    pitch.setFromAxisAngle(X, 0.28 + state.tiltX);
    roll.setFromAxisAngle(Z, -0.2);
    from.turn.copy(roll).multiply(pitch).multiply(yaw);
    from.size.setScalar(2.35);
    to.position.copy(star.home.position).applyMatrix4(jaw.matrixWorld);
    to.turn.copy(jaw.quaternion).multiply(star.home.turn);
    to.size.copy(star.home.size);
    const s = state.seated;
    star.mesh.position.lerpVectors(from.position, to.position, s);
    star.mesh.position.y += Math.sin(s * Math.PI) * 1.6; // comes in from above
    star.mesh.quaternion.slerpQuaternions(from.turn, to.turn, s);
    star.mesh.scale.lerpVectors(from.size, to.size, s);

    for (const t of teeth) {
      t.mesh.material.color.copy(colour.lerpColors(ENAMEL, LIT, t.lit));
      if (!t.star) t.mesh.scale.copy(t.home.size);
      t.mesh.scale.multiplyScalar(1 + t.pop * 0.12);
    }
    renderer.render(scene, camera);
  }

  return {
    state,
    teeth,
    render,
    lights: (area: ToothArea) => teeth.map((t) => AREAS[area](t.position, t.side)),
    turnFor: (area: ToothArea) => TURN[area],
    resize(width: number, height: number, density: number) {
      renderer.setPixelRatio(density);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Keep the whole jaw in view, whatever the shape of the space.
      const distance = Math.max(14.2, 15.4 / camera.aspect);
      camera.position.set(0, distance * 0.5, distance * 0.866);
      camera.lookAt(0, -0.1, 0.25);
      camera.updateProjectionMatrix();
    },
    dispose() {
      for (const shape of Object.values(shapes)) shape.dispose();
      for (const t of teeth) t.mesh.material.dispose();
      gum.material.dispose();
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
