---
version: 1
slug: "app-home-page-tsx"
primary_target: "app/home/page.tsx"
related_targets: []
---

# Homepage (/) surface brief

Scope: public homepage `app/home/page.tsx` (served at `/`). Visitor mode: Persuade.
Audience: owners of small food businesses in Mexico who sell by WhatsApp. Action: create an account ("Crear mi menú gratis" → /auth/register).
Proof: the real product only (demo menu, real LoyaltyCard component, real delivery flow). No testimonials, logos or stats.
User decision (2026-11-30): combine the three dealt structures: chat hero, one-order rail (delivery), order-and-stamp demo (menu + loyalty card).

## Direction contract

THESIS: Pedilo turns a messy WhatsApp thread into a finished order that travels to the door and comes back as a stamp. Refuses the split hero with a floating dashboard and the row of equal feature cards.
OWN-WORLD: Pedilo blue #2451c5, ink #12234a, pale #f5f8fc ground, WhatsApp green #23814c only for messages that reach WhatsApp. Three inks, no gradients, no blobs, no glass. Sora display, Inter Tight text, Plex Mono only for numbers, distances, order ids. Hairline #dce5f3 rules, 12-16px radii, flat surfaces.
STORY: 1) chat: the visitor recognizes their own inbox and sees it resolve into one order; 2) rail: that same order #1042 crosses menu, distance fee, WhatsApp, driver link, delivered, stamp; 3) demo: they place an order themselves and the real loyalty card stamps; 4) also: tables by QR, kitchen ticket, hours; 5) free; FAQ; close.
FIRST VIEWPORT: nav; left 6/12 headline "Menos “¿qué tienen hoy?”. Más pedidos listos." at ~84px with the quoted question struck, lead, primary CTA, three facts; right a tall restaurant chat thread whose loose messages dim as the order message lands with items, delivery fee by km and "sello 7 de 8".
FORM: dealt lead (#6, chat thread) fused with #1 (one-order rail) and #5 (order-and-stamp demo) by user choice; seed d870684a (printed by `impeccable concept-seed --scope surface --mode persuade` on 2026-11-30; the decision page hand.json does not store the seed, and the choice was taken through the structured question tool after the page closed unanswered). Signature interaction: the hero thread resolves once on load; the demo's send button stamps the real card.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
