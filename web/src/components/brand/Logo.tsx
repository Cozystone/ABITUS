export type LogoProps = {
  size?: number;
  withWord?: boolean;
  className?: string;
};

export function Logo({ size = 32, withWord = false, className }: LogoProps) {
  return (
    <span
      className={className}
      role="img"
      aria-label="ABITUS"
      style={{ display: "inline-flex", alignItems: "center", gap: size * 0.24, verticalAlign: "middle" }}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 64 64"
        aria-hidden="true"
        focusable="false"
        style={{ display: "block", flexShrink: 0 }}
      >
        <path fill="currentColor" d="M5 47C14 42 17 15 31 10C37 8 42 11 44 17L54 48L43 53L33 22C25 27 26 49 12 55Z" />
        <path fill="var(--accent, #E54835)" d="M28 42L49 32L52 40L26 52Z" />
      </svg>
      {withWord && (
        <span
          className="display font-semibold"
          aria-hidden="true"
          style={{ fontSize: size * 0.72, letterSpacing: "0.07em", lineHeight: 1 }}
        >
          ABITUS
        </span>
      )}
    </span>
  );
}
