import { Database, ShieldCheck, Terminal } from "lucide-react";
import type { ReactNode } from "react";

const TRUST_HIGHLIGHTS = [
  {
    icon: Database,
    label: "120 Restaurants · 3,000 Dishes",
    sub: "Real menu, spice, allergen & ETA data across 6 cities",
  },
  {
    icon: ShieldCheck,
    label: "Hard Diet & Allergen Guardrails",
    sub: "Deterministic checks enforced in TypeScript & Postgres",
  },
  {
    icon: Terminal,
    label: "Streamable HTTP /mcp",
    sub: "Connect Cursor, Claude Desktop, or MCP Inspector",
  },
];

export function AuthHeroShell({ children }: { children: ReactNode }) {
  return (
    <main className="warm-hero-glow flex-1">
      <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-12 md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] md:py-16">
        <div className="min-w-0 space-y-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#BBF7D0] bg-[#ECFDF3] px-3 py-1 text-xs font-semibold text-[#15803D]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            Server-enforced MCP Safety
          </span>

          <div className="space-y-3">
            <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-tight text-[#1C1917] sm:text-5xl">
              Order food safely with{" "}
              <span className="text-[#EA580C]">Twiggy Genie</span>
            </h1>
            <p className="max-w-lg text-[15px] leading-relaxed text-[#6B625B]">
              A calm AI food concierge that understands Indian diets, blocks
              allergens before they touch your bag, redacts prompt injections,
              and always asks before placing an order.
            </p>
          </div>

          <ul className="grid gap-3 pt-1">
            {TRUST_HIGHLIGHTS.map(({ icon: Icon, label, sub }) => (
              <li key={label} className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#EAE3D9] bg-white text-[#EA580C] shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#1C1917]">
                    {label}
                  </div>
                  <div className="text-xs text-[#6B625B]">{sub}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="warm-card min-w-0 rounded-3xl p-6 sm:p-7">
          {children}
        </div>
      </div>
    </main>
  );
}
