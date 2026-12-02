import React from "react";

// Clean geometric brand monogram: solid rounded tile + play glyph.
// No gradients, no glow — safe on dark and light surfaces.
export default function BrandLogo({ size = 38, radius = 10, title = "Prime Tube" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={title} style={{ display: "block", flexShrink: 0 }}>
      <rect x="2" y="2" width="44" height="44" rx={radius} fill="#2563EB" />
      <path d="M19.5 15.8c0-1.5 1.7-2.4 3-1.6l11.6 7.3c1.2.8 1.2 2.5 0 3.3l-11.6 7.3c-1.3.8-3-.1-3-1.6z" fill="#FFFFFF" />
      <rect x="14" y="33.5" width="20" height="3" rx="1.5" fill="#FFFFFF" opacity="0.55" />
    </svg>
  );
}
