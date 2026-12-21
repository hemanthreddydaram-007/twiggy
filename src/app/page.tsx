import { Activity, Database } from "lucide-react";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
      <div className="rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
          Milestone 1 Foundation Ready
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
          Twiggy Genie
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">
          Next.js 15 App Router, Drizzle ORM PostgreSQL schema (12 tables),
          crypto helpers, shared utilities, and idempotent dataset seeder.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <a
            href="/api/health"
            className="inline-flex items-center gap-2 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800"
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            Check /api/health
          </a>
        </div>
      </div>
    </main>
  );
}
