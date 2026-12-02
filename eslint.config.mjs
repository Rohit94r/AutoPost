import next from "eslint-config-next";

const config = [
  ...next,
  { ignores: [".next/**", "drizzle/**", "playwright-report/**", "test-results/**", "next-env.d.ts", "mailcheap.airoplan/**"] },
];

export default config;
