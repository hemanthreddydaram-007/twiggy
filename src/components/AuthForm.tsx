"use client";

import { ArrowRight, Loader2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  CANONICAL_ALLERGENS,
  CANONICAL_CITIES,
  CANONICAL_DIETS,
  DEFAULT_BUDGET_INR,
} from "@/lib/constants";
import { DietMark } from "./DietMark";

const DEMO_ACCOUNTS = [
  {
    name: "Aarav",
    badge: "Veg Demo",
    email: "veg.demo@twiggy.app",
    city: "Bengaluru",
    diet: "veg",
    allergens: "No Peanut",
    hoverBorder: "hover:border-[#BBF7D0] hover:bg-[#ECFDF3]/55",
  },
  {
    name: "Meera",
    badge: "Jain Demo",
    email: "jain.demo@twiggy.app",
    city: "Mumbai",
    diet: "jain",
    allergens: "No Allergens",
    hoverBorder: "hover:border-[#BBF7D0] hover:bg-[#ECFDF3]/55",
  },
  {
    name: "Karthik",
    badge: "Non-Veg Demo",
    email: "nonveg.demo@twiggy.app",
    city: "Chennai",
    diet: "nonveg",
    allergens: "No Shellfish",
    hoverBorder: "hover:border-[#FED7AA] hover:bg-[#FFF3EB]/60",
  },
];

const DEMO_PASSWORD = "TwiggyDemo123!";

const DIET_LABELS: Record<string, string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export function AuthForm({
  mode,
  onSuccess,
}: {
  mode: "login" | "signup";
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<string>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState(String(DEFAULT_BUDGET_INR));
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pendingKey, setPendingKey] = useState<string | null>(null);

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function completeLogin(
    loginEmail: string,
    loginPassword: string,
    key: string,
  ) {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    setPendingKey(key);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Login failed.");
        return;
      }
      if (onSuccess) {
        onSuccess();
      } else {
        router.replace("/");
        router.refresh();
      }
    } catch {
      setError("Network error while logging in.");
    } finally {
      setSubmitting(false);
      setPendingKey(null);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (mode === "login") {
      await completeLogin(email, password, "form");
      return;
    }

    setError(null);
    if (!address.trim()) {
      setError("Delivery address is required.");
      return;
    }
    setSubmitting(true);
    setPendingKey("form");
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          city,
          address: address.trim(),
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) || DEFAULT_BUDGET_INR,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error?.message ?? "Signup failed.");
        return;
      }
      if (onSuccess) {
        onSuccess();
      } else {
        router.replace("/");
        router.refresh();
      }
    } catch {
      setError("Network error while signing up.");
    } finally {
      setSubmitting(false);
      setPendingKey(null);
    }
  }

  const inputClass =
    "w-full min-w-0 rounded-xl border border-[#E5DDD2] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9C9289] transition focus:border-[#EA580C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/20";

  return (
    <div className="w-full space-y-5">
      {mode === "login" ? (
        <div className="space-y-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#9C9289]">
            One-click demo personas
          </p>
          <div className="grid gap-2">
            {DEMO_ACCOUNTS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                disabled={submitting}
                onClick={() => completeLogin(demo.email, DEMO_PASSWORD, demo.email)}
                className={`group flex items-center justify-between gap-3 rounded-2xl border border-[#EAE3D9] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-left transition active:scale-[0.98] disabled:opacity-60 ${demo.hoverBorder}`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <DietMark diet={demo.diet} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                      <span>{demo.name}</span>
                      <span className="rounded-full bg-white px-2 py-0 text-[10px] font-medium text-[#6B625B] ring-1 ring-[#EAE3D9]">
                        {demo.badge}
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-[#6B625B]">
                      {demo.city} · {DIET_LABELS[demo.diet] ?? demo.diet} ·{" "}
                      {demo.allergens}
                    </div>
                  </div>
                </div>
                {pendingKey === demo.email ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#EA580C]" />
                ) : (
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#9C9289] transition group-hover:translate-x-0.5 group-hover:text-[#EA580C]" />
                )}
              </button>
            ))}
          </div>
          <div className="relative py-2">
            <div className="border-t border-[#EAE3D9]" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white px-2.5 text-[11px] text-[#9C9289]">
              or sign in with email
            </span>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "signup" ? (
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
              Full name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="Aarav Sharma"
            />
          </div>
        ) : null}

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
            Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
            Password
          </label>
          <input
            type="password"
            required
            minLength={mode === "signup" ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
            placeholder={mode === "signup" ? "At least 8 characters" : "Password"}
          />
        </div>

        {mode === "signup" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                  City
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={inputClass}
                >
                  {CANONICAL_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                  Diet
                </label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value)}
                  className={inputClass}
                >
                  {CANONICAL_DIETS.map((d) => (
                    <option key={d} value={d}>
                      {DIET_LABELS[d] ?? d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                  Delivery address
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={inputClass}
                  placeholder="e.g., 100 Feet Road, Indiranagar"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
                  Default budget (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  max={100000}
                  value={defaultBudget}
                  onChange={(e) => setDefaultBudget(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-semibold text-[#1C1917]">
                Excluded allergens
              </span>
              <div className="flex flex-wrap gap-2">
                {CANONICAL_ALLERGENS.map((allergen) => {
                  const selected = allergens.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => toggleAllergen(allergen)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                        selected
                          ? "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] shadow-[0_1px_2px_rgba(220,38,38,0.08)]"
                          : "border-[#EAE3D9] bg-[#FAF7F2] text-[#6B625B] hover:border-[#DDD5C9] hover:text-[#1C1917]"
                      }`}
                    >
                      {selected ? <X className="h-3 w-3 shrink-0" /> : null}
                      {allergen.replace("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}

        {error ? (
          <p className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#EA580C] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_2px_10px_rgba(234,88,12,0.25)] transition hover:bg-[#C2410C] active:scale-[0.98] disabled:opacity-60"
        >
          {submitting && pendingKey === "form" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : null}
          {submitting && pendingKey === "form"
            ? mode === "login"
              ? "Signing in..."
              : "Creating account..."
            : mode === "login"
              ? "Sign in"
              : "Create account"}
        </button>
      </form>

      <p className="text-center text-xs text-[#6B625B]">
        {mode === "login" ? (
          <>
            New to Twiggy Genie?{" "}
            <Link
              href="/signup"
              className="font-semibold text-[#EA580C] hover:underline"
            >
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-[#EA580C] hover:underline"
            >
              Log in
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
