"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Navbar, type ClientUser } from "@/components/Navbar";
import { ProfileForm } from "@/components/ProfileForm";

export default function ProfilePage() {
  const [user, setUser] = useState<ClientUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar user={user} />
      <main className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="mb-6 text-2xl font-semibold tracking-tight text-slate-900">
          Profile &amp; MCP Connection
        </h1>
        {loading ? (
          <p className="text-sm text-slate-500">Loading profile...</p>
        ) : !user ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
            Please{" "}
            <Link href="/login" className="font-medium text-emerald-700 hover:underline">
              log in
            </Link>{" "}
            to manage your profile and generate an MCP Bearer token.
          </div>
        ) : (
          <ProfileForm user={user} onUpdated={setUser} />
        )}
      </main>
    </div>
  );
}
