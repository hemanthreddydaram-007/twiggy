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
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <Navbar user={user} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-10">
        <div className="mb-7">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#1C1917] sm:text-4xl">
            Profile &amp; MCP
          </h1>
          <p className="mt-1 text-sm text-[#6B625B]">
            Manage your server-enforced safety profile and connect external AI
            clients over HTTP.
          </p>
        </div>
        {loading ? (
          <p className="text-sm text-[#6B625B]">Loading profile...</p>
        ) : !user ? (
          <div className="warm-card rounded-3xl p-6 text-sm text-[#6B625B]">
            Please{" "}
            <Link
              href="/login"
              className="font-semibold text-[#EA580C] hover:underline"
            >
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
