import { readFileSync } from "node:fs";
const languages = JSON.parse(readFileSync(new URL("./languages.json", import.meta.url), "utf8"));
export default [{ locale: "en", prefix: "" }, ...languages.map(({ code }) => ({ locale: code, prefix: code + "/" }))];
