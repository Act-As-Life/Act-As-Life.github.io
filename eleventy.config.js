import { validateScript } from "./tools/validate.mjs";
import { readFileSync } from "node:fs";

const site = JSON.parse(readFileSync(new URL("./src/_data/site.json", import.meta.url), "utf8"));

export default function (config) {
  config.setNunjucksEnvironmentOptions({ autoescape: true });
  config.addPassthroughCopy("src/assets");
  config.addPassthroughCopy("src/downloads");
  config.ignores.add("src/downloads/**");
  config.addCollection("scripts", api => api.getFilteredByGlob("src/scripts/*.md").sort((a, b) => a.data.title.localeCompare(b.data.title, "en")));
  config.addFilter("readableDate", value => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(value)));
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
