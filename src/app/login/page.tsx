import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { AuthForm } from "@/components/AuthForm";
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
    <div className="min-h-screen bg-slate-50">
      <Navbar user={null} />
      <main className="mx-auto flex max-w-md flex-col px-4 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            Log in to Twiggy Genie
          </h1>
          <p className="mt-1 mb-5 text-xs text-slate-500">
            Pick a seeded demo persona or sign in with your account.
          </p>
          <AuthForm mode="login" />
        </div>
      </main>
    </div>
  );
}
