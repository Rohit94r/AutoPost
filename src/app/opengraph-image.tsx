import { ImageResponse } from "next/og";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export const alt = `${SITE_NAME}: ${SITE_TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0d0d0d", color: "#f5f5f4" }}>
        <div style={{ fontSize: 40, letterSpacing: 6, textTransform: "uppercase", color: "#a8a29e" }}>{SITE_NAME}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 92, lineHeight: 1.05, letterSpacing: -2 }}>{SITE_TAGLINE}</div>
          <div style={{ fontSize: 34, color: "#a8a29e" }}>LinkedIn · X · Instagram · your website</div>
        </div>
      </div>
    ),
    size,
  );
}
