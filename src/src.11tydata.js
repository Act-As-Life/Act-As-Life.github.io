const language = data => data.edition?.locale || data.variant?.locale || "en";
export default {
  eleventyComputed: {
    locale: language,
    t: data => data.translations[language(data)],
    route: data => ["script", "interpretation"].includes(data.pageKey) ? "scripts/" + (data.edition?.script.fileSlug || data.page.fileSlug) + (data.pageKey === "interpretation" ? "/share/" : "/") : (data.routeSuffix || ""),
    pageTitle: data => data.pageKey === "script" ? (data.edition?.script.data.title || data.title) : data.translations[language(data)].pages[data.pageKey]?.title,
    pageDescription: data => data.pageKey === "script" ? (data.edition?.script.data.description || data.description) : data.translations[language(data)].pages[data.pageKey]?.description
  }
};
