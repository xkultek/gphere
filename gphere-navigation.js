/* GPhere production navigation: shareable article URLs and native browser history. */
(() => {
  "use strict";
  const allowedPages = new Set(["home", "blogs", "community", "about", "terms", "ads"]);
  const urlForPage = (page) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("article");
    if (page === "home") url.searchParams.delete("page");
    else url.searchParams.set("page", page);
    return url.pathname + url.search + url.hash;
  };
  const urlForArticle = (index) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("page");
    url.searchParams.set("article", "editorial-" + Number(index));
    return url.pathname + url.search + url.hash;
  };
  const readRoute = () => {
    const url = new URL(window.location.href);
    const community = url.searchParams.get("community");
    if (community) return { type: "community", slug: community };
    const article = url.searchParams.get("article");
    if (article && /^editorial-\d+$/.test(article)) {
      return { type: "article", index: Number(article.slice(9)) };
    }
    const page = url.searchParams.get("page") || "home";
    return { type: "page", page: allowedPages.has(page) ? page : "home" };
  };
  const originalShowPage = window.showPage;
  const originalRenderArticle = window.renderArticle;
  if (typeof originalShowPage !== "function" || typeof originalRenderArticle !== "function") {
    console.error("GPhere navigation could not initialise: page handlers are missing.");
    return;
  }
  window.showPage = function(page, options = {}) {
    if (!allowedPages.has(page) && page !== "article") return;
    originalShowPage(page);
    if (!options.fromHistory) {
      const target = page === "article" ? window.location.pathname + window.location.search : urlForPage(page);
      if (target !== window.location.pathname + window.location.search) {
        window.history.pushState({ gphere: true, page }, "", target);
      }
    }
  };
  window.renderArticle = function(index, options = {}) {
    const safeIndex = Number(index);
    if (!Number.isInteger(safeIndex) || safeIndex < 0 || safeIndex > 10000) return;
    originalRenderArticle(safeIndex);
    if (!options.fromHistory) {
      const target = urlForArticle(safeIndex);
      if (target !== window.location.pathname + window.location.search) {
        window.history.pushState({ gphere: true, article: safeIndex }, "", target);
      }
    }
  };
  const restoreRoute = () => {
    const route = readRoute();
    if (route.type === "article") window.renderArticle(route.index, { fromHistory: true });
    else if (route.type === "community" && typeof window.renderCommunityArticle === "function") window.renderCommunityArticle(route.slug, { fromHistory: true });
    else window.showPage(route.page || "community", { fromHistory: true });
  };
  window.addEventListener("popstate", restoreRoute);
  const initial = readRoute();
  if (initial.type === "article") window.renderArticle(initial.index, { fromHistory: true });
  else if (initial.type === "community") { /* member article is loaded by the member app after it initialises */ }
  else {
    originalShowPage(initial.page);
    const canonical = urlForPage(initial.page);
    if (canonical !== window.location.pathname + window.location.search) {
      window.history.replaceState({ gphere: true, page: initial.page }, "", canonical);
    }
  }
  window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll('a[href="#"]').forEach((anchor) => {
      anchor.addEventListener("click", (event) => event.preventDefault());
    });
  });
})();
