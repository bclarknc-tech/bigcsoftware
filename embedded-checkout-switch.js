/* Embedded Stripe Checkout switch (prepared Dec 30, 2026; NOT installed on any site yet).
   - Intercepts clicks on this site's buy.stripe.com links and opens Stripe Embedded Checkout in a styled
     overlay on the same page.
   - If /session fails, /config has no publishable key, Stripe.js fails, or the form has not rendered within
     12 seconds, the buyer is sent to the original Payment Link automatically.
   - Course sale: same deadline as nys-sale.js (Jan 7, 2027 11:59:59 PM ET = 2027-01-08 05:00 UTC). After it,
     a sale link is treated as the regular price, and the fallback goes to the regular Payment Link.
   - Modified clicks (ctrl/cmd/shift, middle click) keep the normal Payment Link behaviour.
   Install: <script src="/embedded-checkout-switch.js" defer></script> on each page that has buy buttons. */
(function () {
  "use strict";
  var ENDPOINT = "https://checkout-embedded.bigcs.workers.dev";
  var SALE_END = Date.UTC(2027, 0, 8, 5, 0, 0);
  var RENDER_TIMEOUT_MS = 12000;
  var LINKS = {"https://buy.stripe.com/fZu3cv3BhfLN0HhfV87Vm0u":{"site":"bigcsoftware.com","price":"bigcs-1-county-monthly"},"https://buy.stripe.com/28E9AT3Bhart61B8sG7Vm0t":{"site":"bigcsoftware.com","price":"bigcs-1-county-yearly"},"https://buy.stripe.com/5kQ14n9ZFbvxey710e7Vm0w":{"site":"bigcsoftware.com","price":"bigcs-4-counties-monthly"},"https://buy.stripe.com/6oUfZh8VBart1LlfV87Vm0x":{"site":"bigcsoftware.com","price":"bigcs-4-counties-yearly"},"https://buy.stripe.com/7sYdR90p5dDFcpZ7oC7Vm0y":{"site":"bigcsoftware.com","price":"bigcs-8-counties-monthly"},"https://buy.stripe.com/3cIaEXefV43561BaAO7Vm0z":{"site":"bigcsoftware.com","price":"bigcs-8-counties-yearly"},"https://buy.stripe.com/00w8wP3Bh1UX4XxaAO7Vm0A":{"site":"bigcsoftware.com","price":"bigcs-12-counties-monthly"},"https://buy.stripe.com/9B67sLdbR435ahR9wK7Vm0B":{"site":"bigcsoftware.com","price":"bigcs-12-counties-yearly"},"https://buy.stripe.com/fZufZh7Rx2Z1cpZ8sG7Vm0C":{"site":"bigcsoftware.com","price":"bigcs-16-counties-monthly"},"https://buy.stripe.com/28E6oH1t9435ey7gZc7Vm0D":{"site":"bigcsoftware.com","price":"bigcs-16-counties-yearly"},"https://buy.stripe.com/28E00j9ZFgPR75F9wK7Vm0E":{"site":"bigcsoftware.com","price":"bigcs-20-counties-monthly"},"https://buy.stripe.com/fZu5kD2xddDFey738m7Vm0F":{"site":"bigcsoftware.com","price":"bigcs-20-counties-yearly"},"https://buy.stripe.com/7sYdR9go3czB61B8sG7Vm0g":{"site":"bigcsoftware.com","price":"bigcs-letters-monthly"},"https://buy.stripe.com/8x214n1t9579gGfbES7Vm0v":{"site":"bigcsoftware.com","price":"bigcs-letters-yearly"}};
  var BRAND = {"bigcsoftware.com":{"name":"BIGCS Software","bg":"#F4F7FB","accent":"#0C2340"}};
  var SALE = {};

  function saleEnded() { return Date.now() >= SALE_END; }
  function linkKey(href) {
    try { var u = new URL(href, location.href); if (u.hostname !== "buy.stripe.com") return null; return "https://buy.stripe.com" + u.pathname.replace(/\/+$/, ""); }
    catch (e) { return null; }
  }
  function resolve(href) {
    var key = linkKey(href);
    if (!key || !LINKS[key]) return null;
    var m = LINKS[key];
    var fallback = key;
    var price = m.price;
    var s = SALE[m.site];
    if (s && price === "course-sale" && saleEnded()) { price = "course-regular"; fallback = s.regular; }
    return { site: m.site, price: price, fallback: fallback };
  }

  var stripeJsPromise = null;
  function loadStripeJs() {
    if (window.Stripe) return Promise.resolve();
    if (stripeJsPromise) return stripeJsPromise;
    stripeJsPromise = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://js.stripe.com/clover/stripe.js";
      s.onload = resolve; s.onerror = function () { reject(new Error("stripe_js_failed")); };
      document.head.appendChild(s);
    });
    return stripeJsPromise;
  }
  function withTimeout(p, ms, label) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error(label || "timeout")); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }
  function fetchJson(url, opts, ms) {
    return withTimeout(fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { d.__status = r.status; d.__ok = r.ok; return d; });
    }), ms, "timeout");
  }

  var state = { overlay: null, checkout: null, lastFocus: null };
  function closeOverlay() {
    if (state.checkout) { try { state.checkout.destroy(); } catch (e) {} state.checkout = null; }
    if (state.overlay && state.overlay.parentNode) state.overlay.parentNode.removeChild(state.overlay);
    state.overlay = null;
    document.documentElement.style.overflow = "";
    if (state.lastFocus && state.lastFocus.focus) try { state.lastFocus.focus(); } catch (e) {}
  }
  function openOverlay(site) {
    closeOverlay();
    var b = BRAND[site] || { name: "", bg: "#ffffff", accent: "#0C2340" };
    var ov = document.createElement("div");
    ov.className = "ecs-overlay";
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-modal", "true");
    ov.setAttribute("aria-label", "Checkout");
    ov.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(15,23,42,.62);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px;box-sizing:border-box";
    var panel = document.createElement("div");
    panel.style.cssText = "position:relative;width:100%;max-width:1040px;margin:auto;background:" + b.bg + ";border-radius:16px;box-shadow:0 24px 60px rgba(0,0,0,.35);overflow:hidden";
    var bar = document.createElement("div");
    bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:12px 18px;border-bottom:3px solid " + b.accent + ";font:600 16px/1.3 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:" + b.accent;
    bar.textContent = b.name ? b.name + " checkout" : "Checkout";
    var close = document.createElement("button");
    close.type = "button"; close.setAttribute("aria-label", "Close checkout"); close.textContent = "\u00d7";
    close.style.cssText = "border:0;background:transparent;font-size:28px;line-height:1;cursor:pointer;color:inherit;padding:0 4px";
    close.addEventListener("click", closeOverlay);
    bar.appendChild(close);
    var body = document.createElement("div");
    body.style.cssText = "padding:12px;min-height:320px";
    var loading = document.createElement("p");
    loading.className = "ecs-loading";
    loading.style.cssText = "text-align:center;padding:40px 12px;font:500 15px system-ui,sans-serif;color:#334155";
    loading.textContent = "Loading secure checkout\u2026";
    var mount = document.createElement("div");
    mount.className = "ecs-mount";
    body.appendChild(loading); body.appendChild(mount);
    panel.appendChild(bar); panel.appendChild(body); ov.appendChild(panel);
    ov.addEventListener("click", function (e) { if (e.target === ov) closeOverlay(); });
    document.addEventListener("keydown", function esc(e) { if (e.key === "Escape") { closeOverlay(); document.removeEventListener("keydown", esc); } });
    state.lastFocus = document.activeElement;
    document.body.appendChild(ov);
    document.documentElement.style.overflow = "hidden";
    state.overlay = ov;
    return { loading: loading, mount: mount };
  }

  function fallback(target) {
    closeOverlay();
    window.location.href = target.fallback;
  }

  async function start(target) {
    var ui = openOverlay(target.site);
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; fallback(target); } }, RENDER_TIMEOUT_MS);
    try {
      var cfg = await fetchJson(ENDPOINT + "/config", { method: "GET" }, 8000);
      if (!cfg.__ok || !cfg.publishable_key) throw new Error("no_publishable_key");
      // Ask for the session ourselves first so a failure falls back before Stripe mounts.
      var sess = await fetchJson(ENDPOINT + "/session", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ site: target.site, price: target.price, quantity: 1 })
      }, 10000);
      if (sess.error === "sale_ended" && target.price === "course-sale") {
        target.price = "course-regular";
        var s = SALE[target.site]; if (s) target.fallback = s.regular;
        sess = await fetchJson(ENDPOINT + "/session", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ site: target.site, price: target.price, quantity: 1 })
        }, 10000);
      }
      if (!sess.__ok || !sess.client_secret) throw new Error(sess.error || "session_failed");
      await withTimeout(loadStripeJs(), 8000, "stripe_js_timeout");
      var stripe = window.Stripe(cfg.publishable_key);
      var used = false;
      var init = stripe.createEmbeddedCheckoutPage ? stripe.createEmbeddedCheckoutPage.bind(stripe) : stripe.initEmbeddedCheckout.bind(stripe);
      var checkout = await init({
        fetchClientSecret: async function () {
          if (!used) { used = true; return sess.client_secret; }
          var again = await fetchJson(ENDPOINT + "/session", {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ site: target.site, price: target.price, quantity: 1 })
          }, 10000);
          if (!again.__ok || !again.client_secret) throw new Error("session_failed");
          return again.client_secret;
        },
        onComplete: undefined
      });
      if (done) { try { checkout.destroy(); } catch (e) {} return; }
      state.checkout = checkout;
      checkout.mount(ui.mount);
      // Rendered when Stripe inserts its iframe.
      var check = setInterval(function () {
        if (done) { clearInterval(check); return; }
        if (ui.mount.querySelector("iframe")) {
          done = true; clearTimeout(timer); clearInterval(check);
          if (ui.loading && ui.loading.parentNode) ui.loading.parentNode.removeChild(ui.loading);
        }
      }, 200);
    } catch (e) {
      if (!done) { done = true; clearTimeout(timer); fallback(target); }
    }
  }

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target && e.target.closest ? e.target.closest('a[href*="buy.stripe.com"]') : null;
    if (!a) return;
    var target = resolve(a.getAttribute("href"));
    if (!target) return;
    var here = location.hostname.replace(/^www\./, "");
    if (target.site !== here) return; // only this site's own links
    e.preventDefault();
    start(target);
  }, true);

  window.EmbeddedCheckoutSwitch = { resolve: resolve, start: start, close: closeOverlay, saleEnded: saleEnded };
})();
