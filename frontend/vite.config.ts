import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
// Publish the frozen decision threshold, not the study's future daily labels.
const { threshold } = JSON.parse(
  readFileSync(new URL("./public/study/results.json", import.meta.url), "utf8"),
);
if (typeof threshold !== "number" || !(threshold >= 0 && threshold <= 1))
  throw Error("Invalid v1 study threshold");
export default defineConfig({
  plugins: [tailwindcss()],
  define: { __V1_THRESHOLD__: JSON.stringify(threshold) },
});
