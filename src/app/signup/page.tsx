import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { AuthForm } from "@/components/AuthForm";
import { Navbar } from "@/components/Navbar";
import { getSessionUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function SignupPage() {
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
      <main className="mx-auto flex max-w-lg flex-col px-4 py-10">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            Create your Twiggy Genie account
          </h1>
          <p className="mt-1 mb-5 text-xs text-slate-500">
            Your diet, excluded allergens, and budget are enforced server-side on every order.
          </p>
          <AuthForm mode="signup" />
        </div>
      </main>
    </div>
  );
}
