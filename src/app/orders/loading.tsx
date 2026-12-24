export default function OrdersLoading() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#FAF7F2]">
      <div className="h-14 shrink-0 border-b border-[#EAE3D9] bg-[#FAF7F2]/90">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4">
          <div className="h-7 w-32 animate-pulse rounded-xl bg-[#EFE9DF]" />
          <div className="hidden h-8 w-64 animate-pulse rounded-full bg-[#EFE9DF] sm:block" />
          <div className="h-7 w-28 animate-pulse rounded-full bg-[#EFE9DF]" />
        </div>
      </div>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:py-10">
        <div className="mb-7 space-y-2">
          <div className="h-9 w-48 animate-pulse rounded-xl bg-[#EFE9DF]" />
          <div className="h-4 w-72 max-w-full animate-pulse rounded-lg bg-[#EFE9DF]" />
        </div>

        <div className="space-y-4">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="warm-card rounded-3xl border border-[#EAE3D9] bg-white p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-dashed border-[#DDD5C9] pb-4">
                <div className="space-y-2">
                  <div className="h-5 w-44 animate-pulse rounded-lg bg-[#EFE9DF]" />
                  <div className="h-3.5 w-32 animate-pulse rounded bg-[#EFE9DF]" />
                  <div className="h-3.5 w-52 max-w-full animate-pulse rounded bg-[#EFE9DF]" />
                </div>
                <div className="space-y-2">
                  <div className="h-6 w-16 animate-pulse rounded-lg bg-[#EFE9DF] sm:ml-auto" />
                  <div className="h-3.5 w-28 animate-pulse rounded bg-[#EFE9DF]" />
                </div>
              </div>

              <div className="mt-6 grid grid-cols-5 gap-2">
                {[0, 1, 2, 3, 4].map((step) => (
                  <div key={step} className="flex flex-col items-center gap-2">
                    <div className="h-7 w-7 animate-pulse rounded-full bg-[#EFE9DF]" />
                    <div className="h-2.5 w-12 animate-pulse rounded bg-[#EFE9DF]" />
                  </div>
                ))}
              </div>

              <div className="mt-5 h-12 animate-pulse rounded-2xl bg-[#FAF7F2]" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
