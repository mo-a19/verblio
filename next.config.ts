import type { NextConfig } from "next";
const dev = process.env.NODE_ENV !== "production";
const csp = [
  "default-src 'self'", "img-src 'self' data: blob: https://images.unsplash.com", "style-src 'self' 'unsafe-inline'", "font-src 'self'", "media-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`, `connect-src 'self'${dev ? " ws:" : ""}`,
  "frame-src https://*.daily.co https://www.youtube-nocookie.com https://player.vimeo.com",
  "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self' https://checkout.stripe.com", "object-src 'none'",
].join("; ");
const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "@electric-sql/pglite-socket"],
  outputFileTracingIncludes: { "/**": ["./node_modules/@electric-sql/pglite/dist/**/*", "./node_modules/@electric-sql/pglite-socket/dist/**/*", "./preview/**/*"] },
  turbopack: { root: import.meta.dirname },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "Content-Security-Policy", value: csp },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: 'camera=(self "https://*.daily.co"), microphone=(self "https://*.daily.co"), geolocation=()' },
      // Search engines stay away until the owner sets ALLOW_SEARCH=1 and builds again.
      ...(process.env.ALLOW_SEARCH === "1" ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]),
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
    ] }];
  },
};
export default config;
