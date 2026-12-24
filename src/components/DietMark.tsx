export function DietMark({
  diet,
  className = "",
}: {
  diet: string;
  className?: string;
}) {
  const normalized = diet.toLowerCase();
  const isNonVeg = normalized === "nonveg" || normalized === "non-veg";
  const isEgg = normalized === "egg" || normalized === "eggetarian";

  const borderClass = isNonVeg
    ? "border-[#B42318]"
    : isEgg
      ? "border-[#D97706]"
      : "border-[#15803D]";
  const dotClass = isNonVeg
    ? "bg-[#B42318]"
    : isEgg
      ? "bg-[#D97706]"
      : "bg-[#15803D]";
  const label = isNonVeg
    ? "Non-vegetarian"
    : isEgg
      ? "Eggetarian"
      : normalized === "jain"
        ? "Jain vegetarian"
        : "Vegetarian";

  return (
    <span
      title={label}
      aria-label={label}
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] bg-white ${borderClass} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
    </span>
  );
}

export function BrandEmblem({ size = "md" }: { size?: "sm" | "md" }) {
  const box = size === "sm" ? "h-6 w-6 rounded-lg" : "h-8 w-8 rounded-xl";
  const icon = size === "sm" ? "h-3.5 w-3.5" : "h-4.5 w-4.5";
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-[#EA580C] to-[#F59E0B] text-white shadow-[0_2px_8px_rgba(234,88,12,0.28)] ${box}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={icon}
      >
        {/* Minimal cloche dome + magic sparkle */}
        <path d="M3 17h18" />
        <path d="M5 17a7 7 0 0 1 14 0" />
        <path d="M12 7V5" />
        <circle cx="12" cy="4.2" r="0.8" fill="currentColor" stroke="none" />
        <path d="M18.5 6.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}
