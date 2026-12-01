import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Las instrucciones de los agentes del proyecto viven en CLAUDE.md y .claude/.
  // Se desactiva el AGENTS.md que `next dev` generaría en la raíz.
  agentRules: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
