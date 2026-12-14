/**
 * Checks for lib/embedHtml.ts — the embed proxy helpers.
 * Run: npx tsx lib/embedHtml.test.ts
 */
import { isAllowedTarget, prepareHtml } from "./embedHtml";

let pass = 0;
const failures: string[] = [];

function assert(name: string, cond: boolean, detail = "") {
  if (cond) pass++;
  else failures.push(`✗ ${name}${detail ? `\n    ${detail}` : ""}`);
}

/* ------------------------------------------------------------------ */
/* isAllowedTarget — SSRF guard                                        */
/* ------------------------------------------------------------------ */

assert("allows public https", isAllowedTarget("https://player.example/e/abc.html") !== null);
assert("allows public http", isAllowedTarget("http://player.example/e/abc.html") !== null);
assert("rejects localhost", isAllowedTarget("http://localhost/x") === null);
assert("rejects 127.0.0.1", isAllowedTarget("http://127.0.0.1/x") === null);
assert("rejects 10.x", isAllowedTarget("http://10.0.0.1/x") === null);
assert("rejects 192.168.x", isAllowedTarget("http://192.168.1.1/x") === null);
assert("rejects 169.254.x (metadata)", isAllowedTarget("http://169.254.169.254/latest") === null);
assert("rejects 172.16.x", isAllowedTarget("http://172.16.0.1/x") === null);
assert("allows 172.32.x (outside private range)", isAllowedTarget("http://172.32.0.1/x") !== null);
assert("rejects .internal", isAllowedTarget("http://api.internal/x") === null);
assert("rejects .local", isAllowedTarget("http://box.local/x") === null);
assert("rejects file://", isAllowedTarget("file:///etc/passwd") === null);
assert("rejects javascript:", isAllowedTarget("javascript:alert(1)") === null);
assert("rejects garbage", isAllowedTarget("not a url") === null);
assert("rejects empty", isAllowedTarget("") === null);

/* ------------------------------------------------------------------ */
/* prepareHtml — shim injection                                        */
/* ------------------------------------------------------------------ */

const SRC = "https://player.example/e/abc.html";
const page = "<html><head><title>P</title></head><body><p>hi</p></body></html>";
const out = prepareHtml(page, SRC);

assert("shim injected", out.includes("window.open"));
assert("shim runs before provider body", out.indexOf("window.open") < out.indexOf("<p>hi</p>"));
assert("window.open is reassigned to noop", out.includes("window.open = noop"));
assert("target=_blank neutralised", out.includes('target="_blank"'));
assert("base href injected", out.includes(`<base href="${SRC}">`));
assert("original content preserved", out.includes("<p>hi</p>") && out.includes("<title>P</title>"));

/* Page with no <head> must still get the shim. */
const headless = "<html><body><video src='x'></video></body></html>";
const out2 = prepareHtml(headless, SRC);
assert("headless html gets shim", out2.includes("window.open"));
assert("headless html gets base", out2.includes("<base href="));

/* Fragment with neither head nor html. */
const frag = "<div>just a fragment</div>";
const out3 = prepareHtml(frag, SRC);
assert("fragment gets shim prepended", out3.includes("window.open") && out3.includes("just a fragment"));

/* Nested iframe must be routed back through the proxy. */
const nested = `<html><head></head><body><iframe src="https://cdn.example/embed/xyz"></iframe></body></html>`;
const out4 = prepareHtml(nested, SRC);
assert(
  "nested iframe proxied through /api/embed",
  out4.includes("/api/embed?u=") && out4.includes(encodeURIComponent("https://cdn.example/embed/xyz")),
  out4,
);

/* Relative nested iframe resolves against the provider page. */
const relNested = `<body><iframe src="/embed/local"></iframe></body>`;
const out5 = prepareHtml(relNested, SRC);
assert(
  "relative nested iframe resolved + proxied",
  out5.includes(encodeURIComponent("https://player.example/embed/local")),
  out5,
);

/* Private nested iframe must NOT be proxied (SSRF guard applied). */
const privNested = `<body><iframe src="http://127.0.0.1/secret"></iframe></body>`;
const out6 = prepareHtml(privNested, SRC);
assert("private nested iframe left untouched", !out6.includes("/api/embed?u="), out6);

/* Quotes in the source URL must not break the base tag. */
const quoted = prepareHtml("<head></head>", 'https://x.example/a"b');
assert("base href quote escaped", quoted.includes('href="https://x.example/a&quot;b"'));

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
