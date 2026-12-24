"use client";

import { Loader2, LogOut, MessageSquare, Package, UserCog } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { BrandEmblem, DietMark } from "./DietMark";

export interface ClientUser {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  diet: string;
  allergens: string[];
  defaultBudget: number;
}

function formatDietLabel(diet: string): string {
  switch (diet.toLowerCase()) {
    case "veg":
      return "Veg";
    case "jain":
      return "Jain";
    case "eggetarian":
      return "Egg";
    case "nonveg":
      return "Non-Veg";
    default:
      return diet;
  }
}

export function Navbar({ user }: { user: ClientUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  const navLinks = [
    { href: "/", label: "Chat", icon: MessageSquare },
    { href: "/orders", label: "Orders", icon: Package },
    { href: "/profile", label: "Profile & MCP", icon: UserCog },
  ];

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-[#EAE3D9] bg-[#FAF7F2]/90 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-[#1C1917]"
        >
          <BrandEmblem />
          <span className="text-[17px] tracking-tight">
            <span className="font-bold text-[#1C1917]">Twiggy</span>{" "}
            <span className="font-display font-semibold text-[#EA580C]">
              Genie
            </span>
          </span>
        </Link>

        {user ? (
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-[#EAE3D9] bg-[#F4EFE7] p-1 sm:flex"
          >
            {navLinks.map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-white text-[#1C1917] shadow-[0_1px_3px_rgba(28,25,23,0.08)]"
                      : "text-[#6B625B] hover:text-[#1C1917]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-[#EA580C]" : ""}`}
                    aria-hidden="true"
                  />
                  {label}
                </Link>
              );
            })}
          </nav>
        ) : null}

        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <Link
                href="/profile"
                title="Edit dining & safety preferences"
                className="hidden items-center gap-2 rounded-full border border-[#EAE3D9] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] transition hover:border-[#FED7AA] hover:bg-[#FFF3EB] md:inline-flex"
              >
                <DietMark diet={user.diet} />
                <span>{user.city}</span>
                <span className="text-[#9C9289]">·</span>
                <span>{formatDietLabel(user.diet)}</span>
                <span className="text-[#9C9289]">·</span>
                <span className="font-mono text-[11px] font-medium text-[#1C1917]">
                  ₹{user.defaultBudget}
                </span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-full border border-transparent px-3 py-1.5 text-xs font-medium text-[#6B625B] transition hover:border-[#EAE3D9] hover:bg-[#F4EFE7] hover:text-[#1C1917] active:scale-[0.98] disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{loggingOut ? "Logging out..." : "Logout"}</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              <Link
                href="/login"
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#6B625B] transition hover:bg-[#F4EFE7] hover:text-[#1C1917]"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#EA580C] px-4 py-1.5 text-xs font-semibold text-white shadow-[0_2px_8px_rgba(234,88,12,0.22)] transition hover:bg-[#C2410C]"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>

      {user ? (
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1 border-t border-[#EAE3D9] bg-[#FAF7F2] px-3 py-1.5 sm:hidden"
        >
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full px-2 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? "bg-white text-[#1C1917] shadow-[0_1px_2px_rgba(28,25,23,0.08)]"
                    : "text-[#6B625B] hover:text-[#1C1917]"
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 ${active ? "text-[#EA580C]" : ""}`}
                  aria-hidden="true"
                />
                <span className="truncate">{label}</span>
              </Link>
            );
          })}
        </nav>
      ) : null}
    </header>
  );
}
