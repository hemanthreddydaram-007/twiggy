"use client";

import { Check, Copy, KeyRound, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  CANONICAL_ALLERGENS,
  CANONICAL_CITIES,
  CANONICAL_DIETS,
} from "@/lib/constants";
import type { ClientUser } from "./Navbar";

export function ProfileForm({
  user,
  onUpdated,
}: {
  user: ClientUser;
  onUpdated: (updated: ClientUser) => void;
}) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [defaultBudget, setDefaultBudget] = useState(String(user.defaultBudget));
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [minting, setMinting] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const mcpUrl =
    typeof window !== "undefined" ? `${window.location.origin}/mcp` : "/mcp";

  const clientConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${newToken ?? "YOUR_TWIGGY_MCP_TOKEN"}`,
          },
        },
      },
    },
    null,
    2,
  );

  function toggleAllergen(item: string) {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item],
    );
  }

  async function handleCopy(key: string, text: string) {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          defaultBudget: Number(defaultBudget) || user.defaultBudget,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(data?.error?.message ?? "Failed to update profile.");
        return;
      }
      onUpdated(data.user);
      setSaveMessage("Profile saved.");
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateToken() {
    setMinting(true);
    try {
      const res = await fetch("/api/profile/token", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label: "ui-generated" }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && typeof data.token === "string") {
        setNewToken(data.token);
      }
    } finally {
      setMinting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Profile &amp; Safety Preferences
        </h2>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </div>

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

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Delivery Address
          </label>
          <input
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Default Budget (₹)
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

        <div>
          <span className="mb-1.5 block text-xs font-medium text-slate-700">
            Excluded Allergens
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

        {saveError ? (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {saveError}
          </p>
        ) : null}
        {saveMessage ? (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
            {saveMessage}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Profile"}
        </button>
      </form>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-orange-500" />
          <h2 className="text-base font-semibold text-slate-900">
            Connect Any AI Assistant (MCP)
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">
          Connect Cursor, Claude Desktop, or MCP Inspector directly to your
          per-user Twiggy MCP server. Generating a new token revokes previous
          tokens immediately.
        </p>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            MCP Endpoint URL
          </label>
          <div className="flex gap-2">
            <input
              readOnly
              value={mcpUrl}
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800"
            />
            <button
              type="button"
              onClick={() => void handleCopy("url", mcpUrl)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedKey === "url" ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copy
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={minting}
          onClick={() => void handleGenerateToken()}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          <KeyRound className="h-3.5 w-3.5" />
          {minting ? "Generating..." : "Generate New MCP Bearer Token"}
        </button>

        {newToken ? (
          <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-[11px] font-semibold text-amber-900">
              Copy this token now — it is shown only once:
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={newToken}
                className="flex-1 rounded-md border border-amber-300 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-900"
              />
              <button
                type="button"
                onClick={() => void handleCopy("token", newToken)}
                className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-amber-700"
              >
                {copiedKey === "token" ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                Copy
              </button>
            </div>
          </div>
        ) : null}

        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700">
              Cursor / Claude Desktop / Inspector config
            </span>
            <button
              type="button"
              onClick={() => void handleCopy("snippet", clientConfigSnippet)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
            >
              {copiedKey === "snippet" ? "Copied" : "Copy JSON"}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-100">
            {clientConfigSnippet}
          </pre>
        </div>
      </section>
    </div>
  );
}
