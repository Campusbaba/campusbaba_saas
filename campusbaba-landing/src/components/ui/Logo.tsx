/* eslint-disable @next/next/no-img-element -- static SVG brand files, no optimisation needed */
import clsx from "clsx";

/**
 * Brand assets live in /public/brand. The full logos are drawn on a 1016×280 canvas
 * with the artwork at x 40–971, y 40–240, so we crop that padding with a wrapper.
 */
const CONTENT = { x: 40, y: 40, w: 931, h: 200, canvasH: 280 };

export function BrandLogo({
  height = 40,
  variant = "default",
  className,
}: {
  height?: number;
  variant?: "default" | "white";
  className?: string;
}) {
  const scale = height / CONTENT.h;
  return (
    <span className={clsx("relative block overflow-hidden", className)} style={{ height, width: CONTENT.w * scale }}>
      <img
        src={variant === "white" ? "/brand/campusbaba-logo-white.svg" : "/brand/campusbaba-logo.svg"}
        alt="campusbaba — Coaching Management Platform"
        draggable={false}
        className="absolute max-w-none select-none"
        style={{ height: CONTENT.canvasH * scale, left: -CONTENT.x * scale, top: -CONTENT.y * scale }}
      />
    </span>
  );
}

/** The doyel app icon on its own. `light` uses the pale-blue tile. */
export function BrandIcon({ size = 40, light, className, alt = "" }: { size?: number; light?: boolean; className?: string; alt?: string }) {
  return (
    <img
      src={light ? "/brand/campusbaba-icon-light.svg" : "/brand/campusbaba-icon.svg"}
      width={size}
      height={size}
      alt={alt}
      aria-hidden={alt ? undefined : true}
      draggable={false}
      className={clsx("select-none", className)}
    />
  );
}

export function Logo({ light, className, height = 40 }: { light?: boolean; className?: string; height?: number }) {
  return (
    <a
      href="#top"
      aria-label="campusbaba home"
      className={clsx("group inline-flex items-center transition-transform duration-500 ease-out-expo hover:scale-[1.03]", className)}
    >
      <BrandLogo height={height} variant={light ? "white" : "default"} />
    </a>
  );
}
