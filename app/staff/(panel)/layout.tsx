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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-1 text-sm sm:gap-3">
            <Link href="/staff" className="mr-2 inline-flex min-h-11 items-center font-display tracking-[0.22em]">
              LAYERLINE
            </Link>
            <Link href="/staff" className="inline-flex min-h-11 items-center rounded-full px-3 text-muted hover:text-ink">
              Queue
            </Link>
            <Link href="/staff/machines" className="inline-flex min-h-11 items-center rounded-full px-3 text-muted hover:text-ink">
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
