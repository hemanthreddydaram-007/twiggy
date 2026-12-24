export default function ProfileLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <div className="h-14 shrink-0 border-b border-[#EAE3D9] bg-[#FAF7F2]/90">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4">
          <div className="h-7 w-32 animate-pulse rounded-xl bg-[#EFE9DF]" />
          <div className="hidden h-8 w-64 animate-pulse rounded-full bg-[#EFE9DF] sm:block" />
          <div className="h-7 w-28 animate-pulse rounded-full bg-[#EFE9DF]" />
        </div>
      </div>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-10">
        <div className="mb-7 space-y-2">
          <div className="h-9 w-52 animate-pulse rounded-xl bg-[#EFE9DF]" />
          <div className="h-4 w-80 max-w-full animate-pulse rounded-lg bg-[#EFE9DF]" />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
          {/* Dining & Safety Profile Skeleton */}
          <div className="warm-card space-y-5 rounded-3xl border border-[#EAE3D9] bg-white p-6">
            <div className="space-y-2">
              <div className="h-6 w-48 animate-pulse rounded-lg bg-[#EFE9DF]" />
              <div className="h-3.5 w-64 max-w-full animate-pulse rounded bg-[#EFE9DF]" />
            </div>
            <div className="space-y-2">
              <div className="h-3.5 w-20 animate-pulse rounded bg-[#EFE9DF]" />
              <div className="h-10 w-full animate-pulse rounded-xl bg-[#EFE9DF]" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="h-10 w-full animate-pulse rounded-xl bg-[#EFE9DF]" />
              <div className="h-10 w-full animate-pulse rounded-xl bg-[#EFE9DF]" />
            </div>
            <div className="h-10 w-full animate-pulse rounded-xl bg-[#EFE9DF]" />
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[0, 1, 2, 3].map((d) => (
                <div
                  key={d}
                  className="h-9 animate-pulse rounded-xl bg-[#EFE9DF]"
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2, 3, 4].map((a) => (
                <div
                  key={a}
                  className="h-7 w-16 animate-pulse rounded-full bg-[#EFE9DF]"
                />
              ))}
            </div>
            <div className="h-10 w-36 animate-pulse rounded-full bg-[#EFE9DF]" />
          </div>

          {/* Connect External MCP Client Skeleton */}
          <div className="warm-card space-y-5 rounded-3xl border border-[#EAE3D9] bg-white p-6">
            <div className="space-y-2">
              <div className="h-6 w-56 animate-pulse rounded-lg bg-[#EFE9DF]" />
              <div className="h-3.5 w-72 max-w-full animate-pulse rounded bg-[#EFE9DF]" />
            </div>
            <div className="flex gap-2">
              <div className="h-10 flex-1 animate-pulse rounded-xl bg-[#EFE9DF]" />
              <div className="h-10 w-20 animate-pulse rounded-xl bg-[#EFE9DF]" />
            </div>
            <div className="h-10 w-56 animate-pulse rounded-full bg-[#1C1917]/20" />
            <div className="h-44 w-full animate-pulse rounded-2xl bg-[#1C1917]/90" />
            <div className="flex flex-wrap gap-1.5 border-t border-[#EAE3D9] pt-4">
              {[0, 1, 2, 3, 4, 5, 6, 7].map((t) => (
                <div
                  key={t}
                  className="h-6 w-24 animate-pulse rounded-lg bg-[#EFE9DF]"
                />
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
