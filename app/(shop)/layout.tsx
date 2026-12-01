import { ShopHeader } from "@/components/shop-header";
import { SpaceShell } from "@/components/space/shell";

export const dynamic = "force-dynamic";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <SpaceShell>
      <ShopHeader />
      {children}
    </SpaceShell>
  );
}
