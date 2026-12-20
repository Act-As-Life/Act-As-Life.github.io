import { LIMITS } from "../src/assets/interpretations/schema.js";
const idPattern = /^aal-interpretation-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function validateInterpretations(script) {
  const fail = message => { throw Error((script.page?.inputPath || script.id || "Script") + ": " + message); };
  if (script.interpretations !== undefined && !Array.isArray(script.interpretations)) fail("interpretations must be a list");
  const ids = new Set();
  for (const item of script.interpretations || []) {
    if (!item || typeof item !== "object" || Array.isArray(item) || Object.keys(item).some(key => !["id", "url", "description"].includes(key))) fail("Unexpected interpretation field");
    if (typeof item.id !== "string" || !idPattern.test(item.id)) fail("Invalid permanent interpretation id");
    if (ids.has(item.id)) fail("Duplicate permanent interpretation id"); ids.add(item.id);
    try { const url = new URL(item.url); if (typeof item.url !== "string" || url.protocol !== "https:" || url.username || url.password || item.url.length > LIMITS.url || url.href.length > LIMITS.url) throw Error(); } catch { fail("Interpretation needs an HTTPS URL without credentials"); }
    if (item.description !== undefined && (typeof item.description !== "string" || item.description.length > LIMITS.description || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(item.description))) fail("Invalid optional description (maximum 1000 characters)");
  }
}
export function validatePublicIds(scripts) {
  const scriptIds = new Set(), interpretationIds = new Set();
  for (const script of scripts) {
    if (typeof script.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(script.id)) throw Error("Invalid permanent script id");
    if (scriptIds.has(script.id)) throw Error("Duplicate permanent script id"); scriptIds.add(script.id);
    for (const item of script.interpretations || []) {
      if (interpretationIds.has(item.id)) throw Error("Duplicate permanent interpretation id across scripts"); interpretationIds.add(item.id);
    }
  }
}
