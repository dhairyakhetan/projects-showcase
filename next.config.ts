import type { NextConfig } from "next";

const config: NextConfig = {
  experimental: {
    // The root layout lives in the (site) group, so a wrong URL matches no
    // layout and Next falls back to its bare white 404. This lets
    // src/app/global-not-found.tsx render it in the site's own look.
    globalNotFound: true,
  },
  // /poker and its invite preview run per request and read these at runtime.
  outputFileTracingIncludes: {
    "/poker": ["./src/app/poker/page.html"],
    "/poker/invite.png": ["./src/app/poker/table.jpg", "./src/og-fonts/*.ttf"],
  },
};

export default config;
