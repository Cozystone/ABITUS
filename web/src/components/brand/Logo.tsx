export type LogoProps = {
  size?: number;
  withWord?: boolean;
  className?: string;
};

export function Logo({ size = 32, withWord = false, className }: LogoProps) {
  const file = withWord ? "wordmark" : "mark";
  return <span className={className} role="img" aria-label="ABITUS"
    style={{ display: "inline-block", verticalAlign: "middle", width: withWord ? size * 3.47 : size,
      height: size, backgroundColor: "currentColor",
      mask: `url(/brand/abitus-${file}.svg) left center / contain no-repeat` }} />;
}
