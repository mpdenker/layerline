import Link from "next/link";
import { redirect } from "next/navigation";
import { isStaff } from "@/lib/auth";
import { LogoutButton } from "@/components/staff/logout";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  if (!(await isStaff())) redirect("/staff/login");
  return (
    <div className="min-h-dvh">
      <header className="border-b border-white/10">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4 text-sm">
            <Link href="/staff" className="font-semibold tracking-[0.18em]">
              LAYERLINE
            </Link>
            <Link href="/staff" className="text-muted hover:text-ink">
              Queue
            </Link>
            <Link href="/staff/machines" className="text-muted hover:text-ink">
              Machines
            </Link>
          </div>
          <LogoutButton />
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{children}</div>
    </div>
  );
}
