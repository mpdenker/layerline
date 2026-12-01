import { Starfield } from "@/components/space/starfield";

export default function StaffRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Starfield density="low" />
      <div className="relative z-10">{children}</div>
    </>
  );
}