import clsx from "clsx";

type Variant = "primary" | "outline" | "ghost" | "sun" | "dark";
type Size = "md" | "lg";

const variants: Record<Variant, string> = {
  primary:
    "text-white bg-linear-to-br from-brand to-brand-deep shadow-[0_10px_30px_-8px_rgb(37_99_235/0.7),inset_0_1px_0_rgb(255_255_255/0.25)] hover:shadow-[0_16px_40px_-8px_rgb(37_99_235/0.9),inset_0_1px_0_rgb(255_255_255/0.25)]",
  outline: "bg-white border-[1.5px] border-line hover:border-brand hover:text-brand",
  ghost: "hover:text-brand",
  sun: "bg-sun text-ink shadow-[0_12px_30px_-10px_rgb(250_204_21/0.7)] hover:shadow-[0_18px_40px_-10px_rgb(250_204_21/0.9)]",
  dark: "bg-ink text-white hover:bg-ink-2",
};

const sizes: Record<Size, string> = {
  md: "px-5 py-2.5 text-[15px]",
  lg: "px-7 py-4 text-base",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra?: string) {
  return clsx(
    "group relative inline-flex items-center justify-center gap-2.5 whitespace-nowrap rounded-full font-bold transition-[box-shadow,background,color,border-color,transform] duration-300 ease-out-expo active:scale-[0.97] disabled:opacity-60",
    variants[variant],
    sizes[size],
    extra,
  );
}

export function ButtonLink({
  href,
  variant,
  size,
  className,
  children,
  ...rest
}: { variant?: Variant; size?: Size } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a href={href} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </a>
  );
}
