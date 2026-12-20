import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../src/assets/language.js", import.meta.url), "utf8");
function visit({ path = "/", preferred = ["en"], saved = null, blocked = false, search = "", hash = "" } = {}) {
  let redirect;
  const storage = new Map(saved === null ? [] : [["act-as-life-language", saved]]);
  const links = ["sv", "en"].map(code => ({ dataset: { language: code }, href: "/" + code + "/scripts/", addEventListener(event, callback) { this[event] = callback; } }));
  vm.runInNewContext(source, {
    document: { querySelectorAll: () => links },
    navigator: { languages: preferred, language: "en" },
    window: {
      location: { pathname: path, search, hash, replace: value => { redirect = value; } },
      localStorage: {
        getItem: key => { if (blocked) throw Error("Storage blocked"); return storage.get(key) || null; },
        setItem: (key, value) => { if (blocked) throw Error("Storage blocked"); storage.set(key, value); }
      }
    }
  });
  return { redirect, storage, links };
}

test("first browser preference selects Swedish, including regional tags", () => {
  assert.equal(visit({ preferred: ["sv-SE", "en"] }).redirect, "/sv/");
  assert.equal(visit({ preferred: ["sv-FI"] }).redirect, "/sv/");
});
test("other first preferences select English, even if Swedish is secondary", () => {
  assert.equal(visit({ preferred: ["en-GB", "sv"] }).redirect, "/en/");
  assert.equal(visit({ preferred: ["de-DE", "sv"] }).redirect, "/en/");
});
test("explicit saved choice overrides browser preferences in both directions", () => {
  assert.equal(visit({ preferred: ["sv"], saved: "en" }).redirect, "/en/");
  assert.equal(visit({ preferred: ["en"], saved: "sv" }).redirect, "/sv/");
});
test("invalid saved choice and blocked storage fall back to browser preference", () => {
  assert.equal(visit({ preferred: ["sv"], saved: "invalid" }).redirect, "/sv/");
  assert.equal(visit({ preferred: ["sv"], blocked: true }).redirect, "/sv/");
});
test("direct language links never auto-redirect", () => {
  for (const path of ["/en/", "/sv/", "/sv/scripts/a-scene/", "/en/scripts/a-scene/", "/sv/404.html", "/en/404.html"]) assert.equal(visit({ path, preferred: ["sv"], saved: "en" }).redirect, undefined);
});
test("automatic choice is not saved as an explicit preference", () => {
  assert.equal(visit({ preferred: ["sv"] }).storage.size, 0);
});
test("explicit switch saves the chosen language and keeps query and anchor", () => {
  const result = visit({ path: "/en/scripts/", search: "?from=lesson", hash: "#main" });
  result.links[0].click();
  assert.equal(result.storage.get("act-as-life-language"), "sv");
  assert.equal(result.links[0].href, "/sv/scripts/?from=lesson#main");
});
test("root redirect retains query and anchor", () => {
  assert.equal(visit({ preferred: ["sv"], search: "?from=lesson", hash: "#main" }).redirect, "/sv/?from=lesson#main");
});
test("switch remains usable when saving is blocked", () => {
  const result = visit({ path: "/en/", blocked: true });
  assert.doesNotThrow(() => result.links[0].click());
  assert.equal(result.links[0].href, "/sv/scripts/");
});
