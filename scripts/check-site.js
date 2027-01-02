const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const app = fs.readFileSync("gphere-app.js", "utf8");
const netlify = fs.readFileSync("netlify.toml", "utf8");

const requiredIds = [
  "header-account",
  "page-workspace",
  "workspace-published-list",
  "workspace-published-count",
  "page-profile",
  "profile-form",
  "profile-email-form",
  "profile-password-form",
  "profile-sign-out"
];

for (const id of requiredIds) {
  if (!new RegExp('\\\\bid=["\\\\']' + id + '["\\\\']').test(html)) {
    throw new Error("Missing required page element: #" + id);
  }
}

for (const route of ['"/workspace":"workspace"', '"/profile":"profile"']) {
  if (!app.includes(route)) throw new Error("Missing protected route mapping: " + route);
}

if (!netlify.includes('from = "/*"') || !netlify.includes('to = "/index.html"')) {
  throw new Error("Netlify SPA fallback is missing; direct workspace/profile URLs may 404.");
}

const inlineScripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
  .filter((match) => !/\\bsrc\\s*=/.test(match[1]) && match[2].trim())
  .map((match) => match[2]);

if (!inlineScripts.length) throw new Error("No inline JavaScript found to validate.");
new vm.Script(inlineScripts.join("\\n;\\n"), { filename: "index.inline.js" });

console.log("GPhere static checks passed: required account pages, protected routes, Netlify fallback, and inline JavaScript syntax.");
