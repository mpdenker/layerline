"use client";

import { useEffect, useRef } from "react";

export function CursorGlow() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const dots = Array.from({ length: 8 }, (_, index) => {
      const dot = document.createElement("span");
      dot.className = "pointer-events-none fixed z-[70] h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full";
      dot.style.background = index % 2 ? "rgba(232,121,249,0.7)" : "rgba(103,232,249,0.75)";
      dot.style.opacity = "0";
      root.appendChild(dot);
      return { el: dot, x: 0, y: 0 };
    });
    const target = { x: 0, y: 0, on: false };
    const move = (event: PointerEvent) => {
      target.x = event.clientX;
      target.y = event.clientY;
      target.on = true;
    };
    const hide = () => {
      target.on = false;
    };
    let raf = 0;
    const tick = () => {
      let prevX = target.x;
      let prevY = target.y;
      dots.forEach((dot, index) => {
        const k = 0.35 - index * 0.03;
        dot.x += (prevX - dot.x) * k;
        dot.y += (prevY - dot.y) * k;
        prevX = dot.x;
        prevY = dot.y;
        dot.el.style.transform = `translate(${dot.x}px, ${dot.y}px) translate(-50%, -50%)`;
        dot.el.style.opacity = target.on ? String(0.55 - index * 0.05) : "0";
        dot.el.style.width = `${10 - index}px`;
        dot.el.style.height = `${10 - index}px`;
      });
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerleave", hide);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerleave", hide);
      dots.forEach((dot) => dot.el.remove());
    };
  }, []);

  return <div ref={ref} aria-hidden />;
}
