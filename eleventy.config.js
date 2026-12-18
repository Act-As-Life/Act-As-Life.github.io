import { validateScript } from "./tools/validate.mjs";
import { readFileSync } from "node:fs";

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const site = read("./src/_data/site.json");
const languages = read("./src/_data/languages.json");
const dictionaries = Object.fromEntries(languages.map(({ code }) => [code, read("./src/_data/translations/" + code + ".json")]));

function checkTranslation(reference, value, path) {
  if (Array.isArray(reference)) {
    if (!Array.isArray(value) || !value.length) throw Error("Missing translation list: " + path);
    for (const item of value) checkTranslation(reference[0], item, path + "[]");
  } else if (reference && typeof reference === "object") {
    if (!value || typeof value !== "object" || Object.keys(reference).sort().join() !== Object.keys(value).sort().join()) throw Error("Translation keys differ: " + path);
    for (const key of Object.keys(reference)) checkTranslation(reference[key], value[key], path + "." + key);
  } else if (typeof value !== "string" || !value.trim()) throw Error("Missing translation: " + path);
}
if (!dictionaries.en || new Set(languages.map(item => item.code)).size !== languages.length) throw Error("Language codes must be unique and include en");
for (const { code } of languages) checkTranslation(dictionaries.en, dictionaries[code], code);

export default function (config) {
  config.setNunjucksEnvironmentOptions({ autoescape: true });
  config.addFilter("jsonForScript", value => JSON.stringify(value).replace(/</g, "\\u003c"));
  config.addPassthroughCopy("src/assets");
  config.addPassthroughCopy("src/downloads");
  config.ignores.add("src/downloads/**");
  const scripts = api => {
    const items = api.getFilteredByGlob("src/scripts/*.md").sort((a, b) => a.data.title.localeCompare(b.data.title, "en"));
    const ids = new Set();
    for (const item of items) {
      if (ids.has(item.data.id)) throw Error("Duplicate permanent script id: " + item.data.id);
      ids.add(item.data.id);
    }
    return items;
  };
  config.addCollection("scripts", scripts);
  config.addCollection("scriptVersions", api => scripts(api).flatMap(script => languages.map(({ code }) => ({ locale: code, script }))));
  config.addFilter("localizedUrl", (path, locale) => "/" + locale + "/" + path.replace(/^\/+/, ""));
  config.addFilter("isLocalized", path => languages.some(({ code }) => path.startsWith("/" + code + "/")));
  config.addFilter("socialLocale", locale => ({ en: "en_GB", sv: "sv_SE" })[locale] || locale.replace("-", "_"));
  config.addFilter("languageName", (code, locale, fallback) => {
    try { return new Intl.DisplayNames([locale], { type: "language" }).of(code); } catch { return fallback || code; }
  });
  config.addFilter("downloadLabel", (file, locale) => {
    const text = dictionaries[locale].script;
    const extension = file.url.split(".").pop().toLowerCase();
    return file.labels?.[locale] || (extension === "pdf" ? text.pdf : extension === "md" ? text.markdown : text.download + " " + extension.toUpperCase());
  });
  config.addFilter("readableDate", (value, locale = "en") => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(value)));
  config.addFilter("isoDate", value => new Date(value).toISOString().slice(0, 10));
  config.addFilter("absolute", path => new URL(path, site.url).href);
  config.addFilter("videoUrl", value => {
    const url = new URL(value);
    if (url.protocol !== "https:") throw new Error("Interpretation links must use HTTPS");
    return url.href;
  });
  config.addPreprocessor("validate-scripts", "md", (data, content) => {
    if (data.page.inputPath.startsWith("./src/scripts/")) validateScript(data);
    return content;
  });
  return { dir: { input: "src", output: "_site" }, markdownTemplateEngine: "njk", htmlTemplateEngine: "njk" };
}
