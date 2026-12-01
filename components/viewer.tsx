"use client";

import { Center, Html, OrbitControls, Text } from "@react-three/drei";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DoubleSide, Vector3, type Group, type Mesh } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

type Params = Record<string, string | number | boolean | null>;

const SCENES = new Set(["handlebar", "door", "coaster", "knob", "wall", "desk", "tabletop", "pipes", "panel", "shelf"]);

export function Viewer({
  url,
  color,
  roughness,
  context,
  params,
  bbox,
  process,
}: {
  url: string;
  color: string;
  roughness: number;
  context: string | null;
  params: Params;
  bbox: { x: number; y: number; z: number } | null;
  process: string | null;
}) {
  const [spin, setSpin] = useState(false);
  const [inUse, setInUse] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [bloom, setBloom] = useState(false);
  const [settled, setSettled] = useState(true);
  const showContext = Boolean(context && SCENES.has(context));
  const size = Math.max(bbox?.x ?? 80, bbox?.y ?? 80, bbox?.z ?? 40, 30);
  const span = size * (inUse ? 3.1 : 1.55);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const desktop = window.matchMedia("(min-width: 900px)").matches;
    if (!reduce) setSpin(true);
    if (!reduce && desktop) setBloom(true);
  }, []);

  useEffect(() => {
    setSettled(false);
    const timer = window.setTimeout(() => setSettled(true), 900);
    return () => window.clearTimeout(timer);
  }, [inUse, resetKey]);

  return (
    <div className="hud hud-corners relative h-[52vh] min-h-[320px] overflow-hidden rounded-[28px] sm:h-[68vh]">
      <Canvas
        key={resetKey}
        camera={{ position: [span * 0.85, -span * 1.05, span * 0.78], fov: 35, up: [0, 0, 1] }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ camera }) => {
          camera.up.set(0, 0, 1);
          camera.lookAt(0, 0, 0);
        }}
      >
        <color attach="background" args={["#070814"]} />
        <ambientLight intensity={0.45} />
        <directionalLight position={[50, -40, 90]} intensity={2.2} />
        <directionalLight position={[-70, 30, 40]} intensity={1.5} color={"#e879f9"} />
        <directionalLight position={[40, 80, 10]} intensity={1.1} color={"#67e8f9"} />
        <SpaceDust />
        <gridHelper args={[Math.max(size * 6, 280), 18, "#22d3ee", "#312e81"]} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -size * 0.55]} />
        <Suspense fallback={null}>
          <Center>
            <Assemble>
              <group rotation={context === "door" ? [Math.PI / 2, 0, 0] : [0, 0, 0]}>
                {process === "laser" && !params.program ? (
                  <LaserPlate params={params} color={color} />
                ) : (
                  <Part url={url} color={color} roughness={roughness} />
                )}
                {bbox && !inUse && <Callouts bbox={bbox} />}
              </group>
              {inUse && context && <ContextScene kind={context} params={params} />}
              <Scan height={size} />
            </Assemble>
          </Center>
        </Suspense>
        <Frame span={span} />
        <OrbitControls makeDefault enableDamping autoRotate={spin && settled} autoRotateSpeed={0.65} />
        {bloom && (
          <EffectComposer enableNormalPass={false} multisampling={0}>
            <Bloom intensity={0.35} luminanceThreshold={0.92} mipmapBlur />
          </EffectComposer>
        )}
      </Canvas>
      <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-2">
        <button type="button" className="viewer-btn" onClick={() => setResetKey((value) => value + 1)}>
          Reset camera
        </button>
        <button type="button" className="viewer-btn" onClick={() => setSpin((value) => !value)}>
          {spin ? "Stop spin" : "Spin"}
        </button>
        {showContext && (
          <button type="button" className="viewer-btn" onClick={() => setInUse((value) => !value)}>
            {inUse ? "Part only" : "In use"}
          </button>
        )}
      </div>
    </div>
  );
}

function Frame({ span }: { span: number }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as { target: { set: (x: number, y: number, z: number) => void }; update: () => void } | null;
  const goal = useMemo(() => new Vector3(span * 0.85, -span * 1.05, span * 0.78), [span]);
  const from = useRef(new Vector3());
  const anim = useRef(1);
  useEffect(() => {
    from.current.copy(camera.position);
    anim.current = 0;
  }, [camera, span]);
  useFrame((_, delta) => {
    if (anim.current >= 1) return;
    anim.current = Math.min(1, anim.current + delta * 1.15);
    const eased = 1 - (1 - anim.current) ** 3;
    camera.position.lerpVectors(from.current, goal, eased);
    camera.up.set(0, 0, 1);
    camera.lookAt(0, 0, 0);
    controls?.target.set(0, 0, 0);
    controls?.update();
  });
  return null;
}

function Assemble({ children }: { children: ReactNode }) {
  const ref = useRef<Group>(null);
  const progress = useRef(0);
  useEffect(() => {
    progress.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 0;
  }, []);
  useFrame((_, delta) => {
    if (!ref.current || progress.current >= 1) return;
    progress.current = Math.min(1, progress.current + delta / 1.25);
    const eased = 1 - (1 - progress.current) ** 3;
    ref.current.scale.setScalar(0.12 + 0.88 * eased);
  });
  return <group ref={ref}>{children}</group>;
}

function Scan({ height }: { height: number }) {
  const ref = useRef<Mesh>(null);
  const started = useRef<number | null>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    if (started.current == null) started.current = clock.elapsedTime;
    const elapsed = clock.elapsedTime - started.current;
    ref.current.visible = elapsed < 2.1;
    const sweep = Math.min(1, elapsed / 2.1);
    ref.current.position.z = -height * 0.55 + sweep * height * 1.15;
  });
  return (
    <mesh ref={ref}>
      <boxGeometry args={[height * 1.35, height * 0.08, 0.8]} />
      <meshBasicMaterial color="#67e8f9" transparent opacity={0.45} depthWrite={false} />
    </mesh>
  );
}

function Callouts({ bbox }: { bbox: { x: number; y: number; z: number } }) {
  return (
    <group>
      <Html position={[0, -bbox.y / 2 - 8, 0]} center zIndexRange={[20, 0]}>
        <span className="pointer-events-none whitespace-nowrap rounded-full border border-cyan/40 bg-black/70 px-2 py-0.5 font-display text-[10px] tracking-widest text-cyan">
          {bbox.x.toFixed(0)} mm
        </span>
      </Html>
      <Html position={[bbox.x / 2 + 10, 0, 0]} center zIndexRange={[20, 0]}>
        <span className="pointer-events-none whitespace-nowrap rounded-full border border-fuchsia-300/40 bg-black/70 px-2 py-0.5 font-display text-[10px] tracking-widest text-fuchsia-200">
          {bbox.y.toFixed(0)} mm
        </span>
      </Html>
      <Html position={[0, 0, bbox.z / 2 + 8]} center zIndexRange={[20, 0]}>
        <span className="pointer-events-none whitespace-nowrap rounded-full border border-white/20 bg-black/70 px-2 py-0.5 font-display text-[10px] tracking-widest text-white">
          {bbox.z.toFixed(0)} mm
        </span>
      </Html>
    </group>
  );
}

function SpaceDust() {
  const positions = useMemo(() => {
    const count = 420;
    const data = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      data[index * 3] = (Math.random() - 0.5) * 900;
      data[index * 3 + 1] = (Math.random() - 0.5) * 900;
      data[index * 3 + 2] = (Math.random() - 0.5) * 520;
    }
    return data;
  }, []);
  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#ddd6fe" size={1.5} sizeAttenuation={false} depthWrite={false} transparent opacity={0.75} />
    </points>
  );
}

function LaserPlate({ params, color }: { params: Params; color: string }) {
  const width = Number(params.width_mm || params.diameter_mm) || 160;
  const height = params.diameter_mm ? width : Number(params.height_mm) || 46;
  const text = String(params.text ?? "");
  return (
    <group>
      {params.diameter_mm ? (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[width / 2, width / 2, 3, 64]} />
          <meshStandardMaterial color={color} roughness={0.62} />
        </mesh>
      ) : (
        <mesh>
          <boxGeometry args={[width, height, 3]} />
          <meshStandardMaterial color={color} roughness={0.62} />
        </mesh>
      )}
      {text && (
        <Text
          position={[0, 0, 1.8]}
          font="/fonts/Inter-SemiBold.ttf"
          fontSize={Math.min(height * 0.42, (width * 0.82) / Math.max(text.length * 0.52, 1))}
          color="#24140e"
          anchorX="center"
          anchorY="middle"
          maxWidth={width * 0.84}
        >
          {text}
        </Text>
      )}
    </group>
  );
}

function Part({ url, color, roughness }: { url: string; color: string; roughness: number }) {
  const geometry = useLoader(STLLoader, url);
  useMemo(() => {
    geometry.computeVertexNormals();
    return geometry;
  }, [geometry]);
  return (
    <mesh geometry={geometry} castShadow>
      <meshStandardMaterial color={color} roughness={roughness} metalness={0.18} side={DoubleSide} />
    </mesh>
  );
}

function ContextScene({ kind, params }: { kind: string; params: Params }) {
  if (kind === "handlebar") return <Handlebar diameter={Number(params.bar_diameter_mm) || 32} />;
  if (kind === "door") return <Door />;
  if (kind === "coaster") return <Mug />;
  if (kind === "knob") return <Panel />;
  if (kind === "wall") return <Wall />;
  if (kind === "desk") return <Desk />;
  if (kind === "tabletop") return <Table />;
  if (kind === "pipes") return <Pipes />;
  if (kind === "panel") return <Cable />;
  if (kind === "shelf") return <Shelf />;
  return null;
}

function Handlebar({ diameter }: { diameter: number }) {
  const radius = diameter / 2;
  return (
    <group>
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius, radius, 280, 48]} />
        <meshStandardMaterial color="#9aa3ad" metalness={0.82} roughness={0.28} />
      </mesh>
      <mesh position={[-90, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius + 1, radius + 4, 78, 32]} />
        <meshStandardMaterial color="#1b1e24" roughness={0.75} />
      </mesh>
      <mesh position={[90, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius + 4, radius + 1, 78, 32]} />
        <meshStandardMaterial color="#1b1e24" roughness={0.75} />
      </mesh>
    </group>
  );
}

function Door() {
  return (
    <group>
      <mesh position={[0, 22, 0]}>
        <boxGeometry args={[280, 18, 200]} />
        <meshStandardMaterial color="#5c3a28" roughness={0.7} />
      </mesh>
      <mesh position={[0, 12, 36]}>
        <boxGeometry args={[190, 3, 70]} />
        <meshStandardMaterial color="#3f281c" roughness={0.75} />
      </mesh>
      <mesh position={[0, 12, -48]}>
        <boxGeometry args={[190, 3, 64]} />
        <meshStandardMaterial color="#3f281c" roughness={0.75} />
      </mesh>
    </group>
  );
}

function Mug() {
  return (
    <group>
      <mesh position={[0, 0, 48]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[34, 32, 86, 40]} />
        <meshStandardMaterial color="#f3efe6" roughness={0.38} />
      </mesh>
      <mesh position={[0, 32, 48]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[14, 4, 12, 24]} />
        <meshStandardMaterial color="#f3efe6" roughness={0.38} />
      </mesh>
      <mesh position={[0, 0, -8]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[130, 130, 10, 48]} />
        <meshStandardMaterial color="#2c261f" roughness={0.8} />
      </mesh>
    </group>
  );
}

function Panel() {
  return (
    <mesh position={[0, 0, -8]}>
      <boxGeometry args={[90, 70, 8]} />
      <meshStandardMaterial color="#2a3140" roughness={0.55} metalness={0.2} />
    </mesh>
  );
}

function Wall() {
  return (
    <mesh position={[0, -8, 20]}>
      <boxGeometry args={[180, 8, 140]} />
      <meshStandardMaterial color="#d7d2c8" roughness={0.86} />
    </mesh>
  );
}

function Shelf() {
  return (
    <group>
      <mesh position={[0, 18, -16]}>
        <boxGeometry args={[200, 12, 90]} />
        <meshStandardMaterial color="#d9d3c7" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0, -10]}>
        <boxGeometry args={[150, 70, 8]} />
        <meshStandardMaterial color="#6b4a32" roughness={0.72} />
      </mesh>
    </group>
  );
}

function Desk() {
  return (
    <mesh position={[0, 0, -6]}>
      <boxGeometry args={[220, 140, 8]} />
      <meshStandardMaterial color="#3a2a22" roughness={0.72} />
    </mesh>
  );
}

function Table() {
  return (
    <mesh position={[0, 0, -4]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[70, 70, 6, 40]} />
      <meshStandardMaterial color="#6a4a32" roughness={0.7} />
    </mesh>
  );
}

function Pipes() {
  return (
    <group>
      <mesh position={[0, 0, 28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[10, 10, 36, 24]} />
        <meshStandardMaterial color="#8d97a3" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, -28]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[14, 14, 36, 24]} />
        <meshStandardMaterial color="#8d97a3" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
}

function Cable() {
  return (
    <mesh position={[0, 0, 10]}>
      <cylinderGeometry args={[3.2, 3.2, 70, 16]} />
      <meshStandardMaterial color="#111318" roughness={0.6} />
    </mesh>
  );
}
