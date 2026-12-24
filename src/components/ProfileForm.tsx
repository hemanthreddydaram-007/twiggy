"use client";

import { Check, Copy, KeyRound, Loader2, Save, Terminal, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  CANONICAL_ALLERGENS,
  CANONICAL_CITIES,
  CANONICAL_DIETS,
} from "@/lib/constants";
import { DietMark } from "./DietMark";
import type { ClientUser } from "./Navbar";

const DIET_LABELS: Record<string, string> = {
  veg: "Veg",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

const MCP_TOOLS = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
];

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
      setSaveMessage("Changes saved.");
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

  const inputClass =
    "w-full min-w-0 rounded-xl border border-[#E5DDD2] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9C9289] transition focus:border-[#EA580C] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/20";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
      {/* Left Card — Dining & Safety Profile */}
      <form
        onSubmit={handleSave}
        className="warm-card min-w-0 space-y-5 rounded-3xl p-6"
      >
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1C1917]">
            Dining &amp; Safety Profile
          </h2>
          <p className="mt-1 text-xs text-[#6B625B]">
            These rules are enforced server-side on Genie and external MCP calls.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
            Full Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </div>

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
              Default Budget (₹)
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
          <label className="mb-1 block text-xs font-semibold text-[#1C1917]">
            Delivery Address
          </label>
          <input
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className={inputClass}
          />
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[#1C1917]">
            Diet Preference
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CANONICAL_DIETS.map((d) => {
              const active = diet === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "border-[#BBF7D0] bg-[#ECFDF3] text-[#15803D] shadow-[0_1px_3px_rgba(21,128,61,0.1)]"
                      : "border-[#EAE3D9] bg-[#FAF7F2] text-[#6B625B] hover:border-[#DDD5C9] hover:text-[#1C1917]"
                  }`}
                >
                  <DietMark diet={d} />
                  {DIET_LABELS[d] ?? d}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="mb-2 block text-xs font-semibold text-[#1C1917]">
            Excluded Allergens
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

        {saveError ? (
          <p className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#DC2626]">
            {saveError}
          </p>
        ) : null}
        {saveMessage ? (
          <p className="inline-flex items-center gap-1.5 rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] px-3 py-2 text-xs font-medium text-[#15803D]">
            <Check className="h-3.5 w-3.5 shrink-0" />
            {saveMessage}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-full bg-[#EA580C] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_2px_10px_rgba(234,88,12,0.22)] transition hover:bg-[#C2410C] active:scale-[0.98] disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </form>

      {/* Right Card — Connect External MCP Client */}
      <section className="warm-card min-w-0 space-y-5 rounded-3xl p-6">
        <div>
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#EA580C]" />
            <h2 className="font-display text-xl font-semibold text-[#1C1917]">
              Connect External MCP Client
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#6B625B]">
            Connect Cursor, Claude Desktop, or MCP Inspector directly to your
            per-user Streamable HTTP server. Generating a new token revokes
            previous tokens immediately.
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-[#1C1917]">
            MCP Endpoint URL
          </label>
          <div className="flex gap-2">
            <input
              readOnly
              value={mcpUrl}
              className="min-w-0 flex-1 rounded-xl border border-[#EAE3D9] bg-[#FAF7F2] px-3 py-2 font-mono text-xs text-[#1C1917]"
            />
            <button
              type="button"
              onClick={() => void handleCopy("url", mcpUrl)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#EAE3D9] bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] transition hover:bg-[#F4EFE7]"
            >
              {copiedKey === "url" ? (
                <Check className="h-3.5 w-3.5 text-[#15803D]" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#6B625B]" />
              )}
              Copy
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={minting}
          onClick={() => void handleGenerateToken()}
          className="inline-flex items-center gap-2 rounded-full bg-[#1C1917] px-5 py-2.5 text-xs font-semibold text-[#FAF7F2] transition hover:bg-[#292524] active:scale-[0.98] disabled:opacity-60"
        >
          {minting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <KeyRound className="h-3.5 w-3.5" />
          )}
          {minting ? "Generating..." : "Generate New MCP Bearer Token"}
        </button>

        {newToken ? (
          <div className="space-y-2 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
            <p className="text-[11px] font-semibold text-[#92400E]">
              Copy this token now — it is shown only once:
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={newToken}
                className="min-w-0 flex-1 rounded-lg border border-[#FCD34D] bg-white px-2.5 py-1.5 font-mono text-[11px] text-[#1C1917]"
              />
              <button
                type="button"
                onClick={() => void handleCopy("token", newToken)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#D97706] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B45309]"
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
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#1C1917]">
              Cursor / Claude Desktop / Inspector config
            </span>
            <button
              type="button"
              onClick={() => void handleCopy("snippet", clientConfigSnippet)}
              className="shrink-0 text-[11px] font-semibold text-[#EA580C] hover:underline"
            >
              {copiedKey === "snippet" ? "Copied" : "Copy JSON"}
            </button>
          </div>
          <pre className="max-w-full overflow-x-auto rounded-2xl bg-[#1C1917] p-4 font-mono text-[11px] leading-relaxed text-[#F5F0E8]">
            {clientConfigSnippet}
          </pre>
        </div>

        <div className="border-t border-[#EAE3D9] pt-4">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#9C9289]">
            8 Exposed MCP Tools
          </p>
          <div className="flex flex-wrap gap-1.5">
            {MCP_TOOLS.map((tool) => (
              <span
                key={tool}
                className="rounded-lg border border-[#EAE3D9] bg-[#FAF7F2] px-2 py-1 font-mono text-[10.5px] font-medium text-[#6B625B]"
              >
                {tool}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
