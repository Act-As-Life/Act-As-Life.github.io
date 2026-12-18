// BCP 47 syntax from RFC 5646, including private-use and grandfathered tags.
const grandfathered = new Set("en-gb-oed i-ami i-bnn i-default i-enochian i-hak i-klingon i-lux i-mingo i-navajo i-pwn i-tao i-tay i-tsu sgn-be-fr sgn-be-nl sgn-ch-de art-lojban cel-gaulish no-bok no-nyn zh-guoyu zh-hakka zh-min zh-min-nan zh-xiang".split(" "));
const tagSyntax = /^(?:[a-z]{2,3}(?:-[a-z]{3}){0,3}|[a-z]{4}|[a-z]{5,8})(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?(?:-(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*(?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*(?:-x(?:-[a-z0-9]{1,8})+)?$/i;
const privateSyntax = /^x(?:-[a-z0-9]{1,8})+$/i;

export function canonicalLanguageTag(value) {
  const tag = value.trim().toLowerCase();
  if (privateSyntax.test(tag)) return tag;
  if (!grandfathered.has(tag)) {
    if (!tagSyntax.test(tag)) throw new RangeError("Invalid BCP 47 tag");
    // Repeated variants and extension singletons are not well-formed.
    const parts = tag.split("-");
    let index = 1;
    if (parts[0].length <= 3) for (let count = 0; count < 3 && /^[a-z]{3}$/.test(parts[index] || ""); count++) index++;
    if (/^[a-z]{4}$/.test(parts[index] || "")) index++;
    if (/^(?:[a-z]{2}|[0-9]{3})$/.test(parts[index] || "")) index++;
    const variants = new Set();
    while (/^(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3})$/.test(parts[index] || "")) {
      if (variants.has(parts[index])) throw new RangeError("Repeated language variant");
      variants.add(parts[index++]);
    }
    const extensions = new Set();
    while (index < parts.length && parts[index] !== "x") {
      const singleton = parts[index++];
      if (extensions.has(singleton)) throw new RangeError("Repeated language extension");
      extensions.add(singleton);
      while (index < parts.length && parts[index].length > 1) index++;
    }
  }
  try { return Intl.getCanonicalLocales(tag)[0]; } catch {
    // Intl uses a narrower locale syntax than BCP 47. Keep valid extlang and legacy tags.
    return tag;
  }
}

export function parseLanguageTags(value) {
  if (!value.trim()) return [];
  return [...new Set(value.split(",").map(canonicalLanguageTag))];
}
