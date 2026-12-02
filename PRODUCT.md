# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: owners and staff of small food businesses in Mexico (fondas, taquerías, cafeterías, hamburgueserías, dark kitchens) who already sell through WhatsApp and run the business from a phone.

Secondary audiences that touch the product without an account:

- Their customers, who order from a public menu link in any browser (no app).
- Their delivery drivers, who take and complete a delivery from a private link (no app).

## Product Purpose

Pedilo turns "mándame el menú" chats into complete, ordered orders. The business publishes a menu, shares one link, and receives each order already itemized on WhatsApp and in its dashboard. Success: fewer back-and-forth messages, fewer order mistakes, more repeat customers.

## Positioning

Built around WhatsApp and the phone the business already uses, not around a marketplace. The restaurant keeps its customers, its drivers and its brand; Pedilo organizes the order flow between them.

## Operating Context

- Customer opens the menu link (WhatsApp, Instagram, QR), picks products, customizes them (remove ingredients, add extras), chooses pickup or home delivery, and sends the order.
- Business receives the order in WhatsApp and in the dashboard, with a kitchen ticket (comanda).
- Table service: customers scan a table QR, order, call staff; staff approves or cancels table orders.

## Capabilities and Constraints

- Public menu with categories, photos, extras and removable ingredients.
- Orders delivered to WhatsApp and the dashboard; kitchen ticket.
- Ordering hours with shifts, manual closing and last-order cutoff.
- **Delivery (new):** the business marks its location on a map, sets a maximum radius (up to 50 km) and fee tiers by distance. The customer drops a pin at checkout and sees the fee before sending. The business offers the delivery to **its own driver** through a private link; the driver accepts, sees the map, picks up, delivers and marks it delivered. Statuses "En camino" and "Entregado" show in the dashboard. Pedilo does not provide drivers.
- **Loyalty card (new):** the business designs a stamp card (6 templates, stamp icons such as coffee, taco, pizza, burger, sushi; colors, shapes). Staff give the stamp per order with one action (also walk-in stamps at the counter); the customer receives a private card link by WhatsApp; when the card is complete the reward (percent off, fixed amount off, or a free product) is shown and applied at checkout. Staff can apply it on orders they create.
- Price: Pedilo is free for now (confirmed by the owner, 2026-11-30).

## Brand Commitments

- Name: Pedilo (lowercase wordmark "pedilo"), logo at `public/logoPediloSinfondo.png`.
- Language: Spanish (Mexico), informal "tú".
- Must not feel like an AI startup (see AGENTS.md anti-AI rules).

## Evidence on Hand

- Real product components that can be shown as-is: `app/components/loyalty/LoyaltyCard.tsx` with `LOYALTY_TEMPLATES`.
- No testimonials, customer logos, usage statistics or reviews exist. Do not fabricate them.

## Product Principles

1. The WhatsApp conversation stays; Pedilo removes the chaos around it.
2. Nobody installs anything: customers and drivers work from a link.
3. The restaurant owns its customers, drivers and brand.
4. Show the real product, never invented proof.
