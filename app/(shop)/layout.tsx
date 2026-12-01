import { ShopHeader } from "@/components/shop-header";

export const dynamic = "force-dynamic";

export default function ShopLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative z-10 min-h-dvh">
      <ShopHeader />
      {children}
    </div>
  );
}
