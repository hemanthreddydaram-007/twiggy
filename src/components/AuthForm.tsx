"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  CANONICAL_ALLERGENS,
  CANONICAL_CITIES,
  CANONICAL_DIETS,
  DEFAULT_BUDGET_INR,
} from "@/lib/constants";

const DEMO_ACCOUNTS = [
  {
    name: "Aarav (Veg Demo)",
    email: "veg.demo@twiggy.app",
    city: "Bengaluru",
    diet: "veg",
    allergens: "No Peanuts",
    accent: "border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-900",
  },
  {
    name: "Meera (Jain Demo)",
    email: "jain.demo@twiggy.app",
    city: "Mumbai",
    diet: "jain",
    allergens: "No Allergens",
    accent: "border-amber-200 bg-amber-50/70 hover:bg-amber-50 text-amber-900",
  },
  {
    name: "Karthik (Non-Veg Demo)",
    email: "nonveg.demo@twiggy.app",
    city: "Chennai",
    diet: "nonveg",
    allergens: "No Shellfish",
    accent: "border-orange-200 bg-orange-50/70 hover:bg-orange-50 text-orange-900",
  },
];

const DEMO_PASSWORD = "TwiggyDemo123!";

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

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function completeLogin(loginEmail: string, loginPassword: string) {
    setError(null);
    setSubmitting(true);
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
        router.push("/");
        router.refresh();
      }
    } catch {
      setError("Network error while logging in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (mode === "login") {
      await completeLogin(email, password);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password,
          city,
          ...(address.trim() ? { address: address.trim() } : {}),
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
        router.push("/");
        router.refresh();
      }
    } catch {
      setError("Network error while signing up.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full space-y-6">
      {mode === "login" ? (
        <div className="space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            One-click demo accounts
          </p>
          <div className="grid gap-2">
            {DEMO_ACCOUNTS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                disabled={submitting}
                onClick={() => completeLogin(demo.email, DEMO_PASSWORD)}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition disabled:opacity-60 ${demo.accent}`}
              >
                <div>
                  <div className="text-sm font-semibold">{demo.name}</div>
                  <div className="text-xs opacity-80">
                    {demo.city} · {demo.diet} · {demo.allergens}
                  </div>
                </div>
                <span className="text-xs font-medium">Sign in →</span>
              </button>
            ))}
          </div>
          <div className="relative py-2">
            <div className="border-t border-slate-200" />
            <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-white px-2 text-xs text-slate-400">
              or use email
            </span>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-4">
        {mode === "signup" ? (
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Full name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              placeholder="Aarav Sharma"
            />
          </div>
        ) : null}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Password
          </label>
          <input
            type="password"
            required
            minLength={mode === "signup" ? 8 : 1}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            placeholder={mode === "signup" ? "At least 8 characters" : "Password"}
          />
        </div>

        {mode === "signup" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  City
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  {CANONICAL_CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Diet
                </label>
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                >
                  {CANONICAL_DIETS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Delivery address (optional)
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                  placeholder="Uses city default if blank"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default budget (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  max={100000}
                  value={defaultBudget}
                  onChange={(e) => setDefaultBudget(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700">
                Excluded allergens
              </span>
              <div className="flex flex-wrap gap-1.5">
                {CANONICAL_ALLERGENS.map((allergen) => {
                  const selected = allergens.includes(allergen);
                  return (
                    <button
                      key={allergen}
                      type="button"
                      onClick={() => toggleAllergen(allergen)}
                      className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        selected
                          ? "border-orange-400 bg-orange-500 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {allergen}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}

        {error ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {submitting
            ? "Please wait..."
            : mode === "login"
              ? "Sign in"
              : "Create account"}
        </button>
      </form>

      <p className="text-center text-xs text-slate-500">
        {mode === "login" ? (
          <>
            New to Twiggy Genie?{" "}
            <Link
              href="/signup"
              className="font-medium text-emerald-700 hover:underline"
            >
              Create an account
            </Link>
          </>
        ) : (
          <>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-emerald-700 hover:underline"
            >
              Log in
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
