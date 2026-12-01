"use client";

import { useEffect, useRef } from "react";

type Star = { x: number; y: number; z: number; r: number; hue: number };

export function Starfield({ density = "full" }: { density?: "full" | "low" }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const count = density === "low" ? 70 : mobile ? 90 : 180;
    let stars: Star[] = [];
    let width = 0;
    let height = 0;
    let raf = 0;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let scroll = 0;
    let shot: { x: number; y: number; vx: number; vy: number; life: number } | null = null;
    let shotIn = 1.2;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, density === "low" ? 1 : 1.5);
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      canvas!.style.width = `${width}px`;
      canvas!.style.height = `${height}px`;
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        z: Math.random(),
        r: Math.random() * 1.4 + 0.3,
        hue: Math.random(),
      }));
    }

    function onMove(event: PointerEvent) {
      pointer.tx = (event.clientX / width - 0.5) * 18;
      pointer.ty = (event.clientY / height - 0.5) * 12;
    }
    function onScroll() {
      scroll = window.scrollY;
    }
    function onTilt(event: DeviceOrientationEvent) {
      if (event.gamma == null || event.beta == null) return;
      pointer.tx = Math.max(-20, Math.min(20, event.gamma)) * 0.6;
      pointer.ty = Math.max(-20, Math.min(20, event.beta - 40)) * 0.35;
    }

    function draw(time: number) {
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      const nebulaShift = scroll * 0.08;
      ctx!.clearRect(0, 0, width, height);
      const g1 = ctx!.createRadialGradient(width * 0.8 + pointer.x, height * 0.15 + nebulaShift, 20, width * 0.8, height * 0.1, width * 0.55);
      g1.addColorStop(0, "rgba(168, 85, 247, 0.22)");
      g1.addColorStop(1, "transparent");
      const g2 = ctx!.createRadialGradient(width * 0.15 - pointer.x, height * 0.7 - nebulaShift, 10, width * 0.2, height * 0.75, width * 0.5);
      g2.addColorStop(0, "rgba(34, 211, 238, 0.14)");
      g2.addColorStop(1, "transparent");
      const g3 = ctx!.createRadialGradient(width * 0.55, height * 0.9, 10, width * 0.5, height, width * 0.4);
      g3.addColorStop(0, "rgba(236, 72, 153, 0.12)");
      g3.addColorStop(1, "transparent");
      ctx!.fillStyle = g1;
      ctx!.fillRect(0, 0, width, height);
      ctx!.fillStyle = g2;
      ctx!.fillRect(0, 0, width, height);
      ctx!.fillStyle = g3;
      ctx!.fillRect(0, 0, width, height);

      for (const star of stars) {
        const depth = 0.35 + star.z * 0.9;
        const x = star.x + pointer.x * depth + Math.sin(time * 0.00015 + star.y) * (reduce ? 0 : 6 * star.z);
        const y = ((star.y + pointer.y * depth + (reduce ? 0 : time * 0.004 * (0.2 + star.z)) + nebulaShift * star.z) % (height + 8)) - 4;
        const twinkle = reduce ? 0.8 : 0.55 + Math.sin(time * 0.002 + star.x) * 0.35;
        ctx!.beginPath();
        ctx!.fillStyle = star.hue > 0.82 ? `rgba(232, 121, 249, ${twinkle})` : star.hue > 0.7 ? `rgba(103, 232, 249, ${twinkle})` : `rgba(236, 240, 255, ${twinkle})`;
        ctx!.arc(x, y, star.r * (mobile ? 0.8 : 1), 0, Math.PI * 2);
        ctx!.fill();
      }

      if (!reduce && density === "full") {
        shotIn -= 0.016;
        if (!shot && shotIn <= 0) {
          shot = { x: Math.random() * width * 0.8, y: Math.random() * height * 0.4, vx: 9 + Math.random() * 6, vy: 3 + Math.random() * 3, life: 1 };
          shotIn = 2.4 + Math.random() * 3;
        }
        if (shot) {
          ctx!.strokeStyle = `rgba(226, 232, 255, ${shot.life})`;
          ctx!.lineWidth = 1.4;
          ctx!.beginPath();
          ctx!.moveTo(shot.x, shot.y);
          ctx!.lineTo(shot.x - shot.vx * 5, shot.y - shot.vy * 5);
          ctx!.stroke();
          shot.x += shot.vx;
          shot.y += shot.vy;
          shot.life -= 0.02;
          if (shot.life <= 0 || shot.x > width) shot = null;
        }
      }
      if (!reduce) raf = requestAnimationFrame(draw);
    }

    resize();
    draw(performance.now());
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("deviceorientation", onTilt);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("deviceorientation", onTilt);
    };
  }, [density]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0" />;
}
