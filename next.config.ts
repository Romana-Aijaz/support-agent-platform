import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

export default function config(phase: string): NextConfig {
  return {
    reactStrictMode: true,
    poweredByHeader: false,
    // CLAUDE.md is the only agent instructions file here.
    agentRules: false,
    experimental: { agentUpgrade: false },
    env: {
      // The mock API is on in `next dev` and off in a build unless asked for. Always defined,
      // so the bundler can leave the mock and its fixtures out of a real build.
      NEXT_PUBLIC_API_MOCKING: process.env.NEXT_PUBLIC_API_MOCKING ?? (phase === PHASE_DEVELOPMENT_SERVER ? "on" : "off"),
    },
  };
}
