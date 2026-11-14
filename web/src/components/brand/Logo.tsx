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
      style={{ display: "inline-flex", alignItems: "center", gap: size * 0.42, verticalAlign: "middle" }}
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
        <path fill="currentColor" d="M8 54 27 10H37L56 54H45L32 23 19 54Z" />
        <path fill="var(--accent, #E54835)" d="M27 38H37V46H27Z" />
      </svg>
      {withWord && (
        <span
          className="display font-semibold"
          aria-hidden="true"
          style={{ fontSize: size * 0.72, letterSpacing: "0.14em", lineHeight: 1 }}
        >
          ABITUS
        </span>
      )}
    </span>
  );
}
