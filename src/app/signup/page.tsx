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
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <Navbar user={null} />
      <main className="warm-hero-glow flex flex-1 flex-col items-center px-4 py-10 sm:py-14">
        <div className="warm-card w-full max-w-lg rounded-3xl p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1917]">
              Create your account
            </h1>
            <p className="mt-1.5 text-sm text-[#6B625B]">
              Your diet, excluded allergens, and budget are enforced server-side
              on every order.
            </p>
          </div>
          <AuthForm mode="signup" />
        </div>
      </main>
    </div>
  );
}
