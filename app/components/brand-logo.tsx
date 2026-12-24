import type { CSSProperties } from "react";

type BrandLogoProps = {
  width?: CSSProperties["width"];
  height?: CSSProperties["height"];
  className?: string;
  style?: CSSProperties;
};

export default function BrandLogo({
  width = 32,
  height = 32,
  className,
  style,
}: BrandLogoProps) {
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        display: "inline-block",
        flex: "0 0 auto",
        width,
        height,
        backgroundColor: "currentColor",
        maskImage: "url('/nemesis-logo.svg')",
        maskMode: "luminance",
        maskPosition: "center",
        maskRepeat: "no-repeat",
        maskSize: "auto 120%",
        WebkitMaskImage: "url('/nemesis-logo.svg')",
        WebkitMaskPosition: "center",
        WebkitMaskRepeat: "no-repeat",
        WebkitMaskSize: "auto 120%",
        ...style,
      }}
    />
  );
}
