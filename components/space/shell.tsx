"use client";

import type { ReactNode } from "react";
import { CartDrawer } from "./cart-drawer";
import { CursorGlow } from "./cursor";
import { Starfield } from "./starfield";

export function SpaceShell({ children }: { children: ReactNode }) {
  return (
    <>
      <Starfield />
      <CursorGlow />
      <div className="relative z-10 min-h-dvh">{children}</div>
      <CartDrawer />
    </>
  );
}
