import clsx from "clsx";

export function Logo({ light, className }: { light?: boolean; className?: string }) {
  return (
    <a href="#top" aria-label="CampusBaba home" className={clsx("inline-flex items-center gap-2.5 text-[21px] font-semibold tracking-tight", light && "text-white", className)}>
      <span className="grid h-[38px] w-[38px] place-items-center rounded-xl bg-linear-to-br from-violet to-pink text-white shadow-[0_8px_20px_-6px_rgb(124_92_255/0.7)]">
        <svg viewBox="0 0 32 32" fill="none" className="w-6">
          <path d="M16 4 3 11l13 7 13-7-13-7Z" fill="currentColor" />
          <path d="M8 14.5v6.2c0 1.6 3.6 4.3 8 4.3s8-2.7 8-4.3v-6.2l-8 4.3-8-4.3Z" fill="currentColor" opacity=".55" />
          <path d="M28 11v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
      <span>
        Campus<b className={clsx("font-extrabold", light ? "text-lime" : "text-violet")}>Baba</b>
      </span>
    </a>
  );
}
