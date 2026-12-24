import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { AuthForm } from "@/components/AuthForm";
import { AuthHeroShell } from "@/components/AuthHeroShell";
import { Navbar } from "@/components/Navbar";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function LoginPage() {
  const cookieStore = await cookies();
  const user = await getSessionUser({
    cookies: cookieStore,
  } as unknown as NextRequest);
  if (user) {
    redirect("/");
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <Navbar user={null} />
      <AuthHeroShell>
        <div className="mb-5">
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#1C1917]">
            Welcome back
          </h2>
          <p className="mt-1 text-xs text-[#6B625B]">
            Try a seeded demo persona or sign in with your account.
          </p>
        </div>
        <AuthForm mode="login" />
      </AuthHeroShell>
    </div>
  );
}
