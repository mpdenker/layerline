"use client";

import { Center, OrbitControls, Text } from "@react-three/drei";
import { Canvas, useLoader, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { DoubleSide } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

type Params = Record<string, string | number | boolean | null>;

const SCENES = new Set(["handlebar", "door", "coaster", "knob", "wall", "desk", "tabletop", "pipes", "panel"]);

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
  const showContext = Boolean(context && SCENES.has(context));
  const size = Math.max(bbox?.x ?? 80, bbox?.y ?? 80, bbox?.z ?? 40, 30);
  const span = size * (inUse ? 3.1 : 1.55);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setSpin(false);
  }, []);

  return (
    <div className="relative h-[52vh] min-h-[320px] overflow-hidden rounded-[28px] border border-white/10 bg-[#090b10] sm:h-[68vh]">
      <Canvas
        key={`${resetKey}-${inUse ? "use" : "part"}`}
        camera={{ position: [span * 0.85, -span * 1.05, span * 0.78], fov: 35, up: [0, 0, 1] }}
        dpr={[1, 1.8]}
        onCreated={({ camera }) => {
          camera.up.set(0, 0, 1);
          camera.lookAt(0, 0, 0);
        }}
      >
        <color attach="background" args={["#090b10"]} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[40, -30, 80]} intensity={2.4} />
        <directionalLight position={[-30, 40, 20]} intensity={0.55} color={"#7dd3fc"} />
        <Suspense fallback={null}>
          <Center>
            <group rotation={context === "door" ? [Math.PI / 2, 0, 0] : [0, 0, 0]}>
              {process === "laser" ? (
                <LaserPlate params={params} color={color} />
              ) : (
                <Part url={url} color={color} roughness={roughness} />
              )}
            </group>
            {inUse && context && <ContextScene kind={context} params={params} />}
          </Center>
        </Suspense>
        <Frame span={span} />
        <OrbitControls makeDefault enableDamping autoRotate={spin} autoRotateSpeed={1.35} />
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
  useLayoutEffect(() => {
    camera.up.set(0, 0, 1);
    camera.position.set(span * 0.85, -span * 1.05, span * 0.78);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    controls?.target.set(0, 0, 0);
    controls?.update();
  }, [camera, controls, span]);
  return null;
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
