---
name: Pedilo
description: Recibe pedidos claros, directo en WhatsApp.
colors:
  pedilo-blue: "#2451c5"
  pedilo-blue-deep: "#1e40af"
  pedilo-blue-mid: "#315fe8"
  pedilo-blue-soft: "#eaf0ff"
  pedilo-blue-pale: "#f5f8fc"
  pedilo-blue-wash: "#f8fafe"
  pedilo-ink: "#12234a"
  pedilo-ink-strong: "#10224a"
  pedilo-ink-body: "#243556"
  pedilo-muted: "#65738a"
  pedilo-subtle: "#8996a9"
  pedilo-line: "#dce5f3"
  pedilo-line-field: "#d7e1ef"
  pedilo-line-inner: "#eef2f8"
  pedilo-success: "#23814c"
  pedilo-danger: "#b42318"
  surface: "#ffffff"
typography:
  display:
    fontFamily: "Sora, Arial, Helvetica, sans-serif"
    fontSize: "clamp(2.6rem, 6.4vw, 5.4rem)"
    fontWeight: 600
    lineHeight: 0.98
    letterSpacing: "-0.04em"
  headline:
    fontFamily: "Sora, Arial, Helvetica, sans-serif"
    fontSize: "clamp(2.25rem, 5vw, 3.75rem)"
    fontWeight: 600
    lineHeight: 1.02
    letterSpacing: "-0.04em"
  title:
    fontFamily: "Sora, Arial, Helvetica, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Inter Tight, Arial, Helvetica, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.75
  body-lead:
    fontFamily: "Inter Tight, Arial, Helvetica, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 2rem
  label:
    fontFamily: "Inter Tight, Arial, Helvetica, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.25
  mono:
    fontFamily: "IBM Plex Mono, SFMono-Regular, Consolas, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"tnum\""
rounded:
  sm: "0.45rem"
  md: "0.6rem"
  lg: "0.75rem"
  xl: "1.05rem"
  2xl: "1.35rem"
  3xl: "1.65rem"
  full: "999px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  gutter: "20px"
  gutter-lg: "32px"
  section: "80px"
  section-lg: "112px"
components:
  button-primary:
    backgroundColor: "{colors.pedilo-blue}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "0 24px"
    height: "52px"
  button-primary-hover:
    backgroundColor: "{colors.pedilo-blue-deep}"
  button-ink:
    backgroundColor: "{colors.pedilo-ink}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  button-ink-hover:
    backgroundColor: "{colors.pedilo-blue}"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.pedilo-ink-body}"
    typography: "{typography.label}"
    rounded: "{rounded.xl}"
    padding: "0 16px"
    height: "44px"
  chip-filter:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.pedilo-muted}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "8px 14px"
  chip-filter-selected:
    backgroundColor: "{colors.pedilo-ink}"
    textColor: "{colors.surface}"
  toggle-selected:
    backgroundColor: "{colors.pedilo-blue-soft}"
    textColor: "{colors.pedilo-blue-deep}"
    rounded: "{rounded.lg}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.pedilo-ink-body}"
    rounded: "{rounded.xl}"
    padding: "0 12px"
    height: "44px"
  card:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.2xl}"
    padding: "20px"
  panel-pale:
    backgroundColor: "{colors.pedilo-blue-pale}"
    rounded: "{rounded.3xl}"
    padding: "40px 56px"
---

# Design System: Pedilo

## Overview

**Creative North Star: "The Clear Ticket"**

Pedilo is a working tool for a phone-first food business, and its visual system reads like a well-kept order ticket: cool pale paper, one confident blue ink, navy text, and thin blue-grey rules that separate one fact from the next. Every surface (dashboard, create-menu, the public homepage) is built from the same three inks on the same pale ground, so a restaurant owner meets the same product on the marketing page that they will use at the counter.

Density is practical rather than airy. Screens are made of hairline-divided lists, rounded white cards on a pale field, and solid blue buttons sized for thumbs (44-52px tall). Display type is Sora, set semibold and tightly tracked; everything the owner reads to work is Inter Tight; and IBM Plex Mono appears only where the information is literally a number on a ticket (times, order ids, distances, step numbers). The app shell carries a faint blueprint atmosphere (two pale radial washes and a 40px grid at 3.5% blue) behind content; content surfaces themselves stay flat and solid.

The homepage expresses this world on a white page with full-bleed pale bands, shows real product parts (the chat, the order, the real LoyaltyCard) instead of illustrations, and closes on a solid blue band, the one place the blue becomes a ground.

**Key Characteristics:**
- Three inks: Pedilo blue for action, navy ink for text and selection, pale blue-grey for ground.
- Hairline blue-grey rules (1px) do most of the structural work.
- Rounded but not soft: 12-17px on controls, 22-26px on large panels.
- Sora display, tightly tracked; Inter Tight for all working text; Plex Mono for ticket facts only.
- Flat surfaces; shadows are rare, blue-tinted, and reserved for objects that "land" or float.

## Colors

A cool, single-accent palette: one saturated blue against navy ink and pale blue-grey paper, with green and red held for state.

### Primary
- **Pedilo Blue** (pedilo-blue): the action color. Primary buttons, the add-to-cart and quantity controls, active stage rails, checkbox fill, focus outlines, icon accents in fact lists. It is by far the most used color in the codebase.
- **Deep Pedilo Blue** (pedilo-blue-deep): hover and pressed state of every blue control; text color of the selected item in the dashboard nav; focus rings at 20-30% alpha.
- **Bright Pedilo Blue** (pedilo-blue-mid): defined in the shared palette as a brighter step; rare in components.

### Secondary
- **WhatsApp Green** (pedilo-success): success and "open" state (the "Abierto" dot, cart-add feedback) and anything that is, or reaches, WhatsApp. On the homepage the WhatsApp message bubbles are a pale green tint (#e4f4e9) with dark green text (#173b25); that tint appears nowhere else.

### Tertiary
- **Ticket Red** (pedilo-danger): errors and destructive actions in the dashboard (error panels on a #fff7f6 ground with #f3c7c3 border, focus ring on invalid fields).

### Neutral
- **Pedilo Ink** (pedilo-ink): headings, primary text, the selected-filter fill, the ink button. Pedilo Ink Strong (pedilo-ink-strong) is its near-identical twin used in dashboard headings and modal scrims (at 30%).
- **Body Ink** (pedilo-ink-body): the dashboard's working text and field labels, and the text of outline buttons. Homepage body copy uses the slightly lighter #4a5878 for leads and paragraphs and #34425f for list text.
- **Muted Slate** (pedilo-muted): secondary text, inactive nav links, captions, unselected chips.
- **Subtle Slate** (pedilo-subtle): timestamps, placeholder-weight text, disabled button fill, dashed ticket rules.
- **Pale Paper** (pedilo-blue-pale): the page ground (html/body), pale panels, homepage alternate bands, the chat body.
- **Wash** (pedilo-blue-wash): the footer strip of the demo order form; the faintest tint.
- **Soft Blue** (pedilo-blue-soft): selected-toggle and selected-nav background, avatar chips, add-on chips, hover on quiet icon buttons.
- **Hairline** (pedilo-line): the default 1px rule for cards, sections, dividers and list borders.
- **Field Line** (pedilo-line-field): input and select borders in the dashboard (with #c9d7ea as the slightly stronger outline-button border, #9eb3d8 on hover).
- **Inner Line** (pedilo-line-inner): dividers inside a card, between list rows (#e8eef6 is its dashboard twin).
- **Surface** (surface): cards, inputs, the homepage page ground.

### Named Rules
**The One Ink Rule.** Pedilo Blue is the only action color. A control that does something is blue (or navy when it is the secondary step); its hover is Deep Pedilo Blue. No second accent hue is introduced for emphasis.

**The Green Means Delivered Rule.** Green is state, not decoration: success, "open", and WhatsApp messages. It never colors a button or a heading.

**The Selected Is Navy Or Wash Rule.** A pressed filter chip fills with Pedilo Ink and white text; a selected segment or nav item uses the Soft Blue wash with blue text. Pick by control type, never invent a third selected style.

## Typography

**Display Font:** Sora (with Arial, Helvetica, sans-serif), via `--font-sora`
**Body Font:** Inter Tight (with Arial, Helvetica, sans-serif), via `--font-inter-tight`
**Label/Mono Font:** IBM Plex Mono (with SFMono-Regular, Consolas, monospace), via `--font-ibm-plex-mono`

**Character:** Sora gives the product a round, friendly geometric voice when set semibold and pulled tight; Inter Tight keeps the working text compact and legible on a phone. Plex Mono is the ticket printer.

### Hierarchy
- **Display** (600, clamp(2.6rem, 6.4vw, 5.4rem), 0.98, -0.04em): the homepage hero headline only. The closing "Gratis." scales further to clamp(4rem, 13vw, 10rem) at 0.85.
- **Headline** (600, 2.25rem rising to 3.75rem at sm, 1.02, -0.04em): homepage section titles, balanced with `text-wrap: balance`. Dashboard page titles use the same family at 1.5-3rem with -0.03 to -0.055em tracking.
- **Title** (600, 1.25-2rem, ~1.25, -0.03em): card titles, stage titles, dialog titles, customer names on an order.
- **Body** (400, 1rem, 1.75): paragraphs, capped at ~28rem (`max-w-md`) beside a visual and ~34rem for a lead. **Body Lead** (1.125-1.25rem, 2rem line) for section intros.
- **Label** (600-700, 0.875rem): buttons, nav links, chips, row names, form labels. Buttons are bold (700); nav links semibold (600). Labels are sentence case.
- **Mono** (400-500, 0.6875-0.8125rem, tabular): times, order ids (#1042), distances (3.2 km), step numbers (01-06), the kitchen ticket. Prices in proportional text use `tabular-nums` instead of mono.

### Named Rules
**The Ticket Fact Rule.** IBM Plex Mono is reserved for values a printer or clock would produce: times, ids, distances, counters. Never for headings, labels, or prose.

**The Tight Display Rule.** Every Sora heading is semibold (600) with negative tracking between -0.025em (the global h1-h6 default) and -0.04em. Sora is never set light or at default tracking.

## Layout

Content sits in a centered container of 80rem (1280px, `max-w-7xl`) with 20px side padding, 32px from lg (1024px); the dashboard shell widens to 1440px with 16/32/40px padding. Homepage sections breathe at 80px vertical padding, 96-112px from lg, and alternate white and Pale Paper full-bleed bands separated by hairline rules.

Two-column compositions use asymmetric `minmax(0, …fr)` grids rather than equal halves: text column against a fixed-max visual (1fr / 480px in the hero, 1fr / 26rem for title-and-lead headers, 1.05fr / 0.95fr for the demo). Below lg everything stacks into a single column; the desktop tab rail of the order journey becomes a vertical numbered timeline on a 2px navy spine.

Below 48rem (768px) the dashboard swaps its top nav for a 64px bottom bar plus safe-area inset, exposed as `--mobile-nav-h`; anything fixed to the bottom or scrolled to the end must add it. Touch targets are 44px minimum (`min-h-11`), primary calls to action 52px (`min-h-13`). Spacing follows Tailwind's 4px grid; recurring steps are 8, 12, 16, 20 and 24px inside components and 40-64px between major columns.

## Elevation & Depth

Pedilo is flat by default. Depth comes from tonal layering (white cards on Pale Paper, Pale Paper panels on white) and from 1px Hairline borders. Shadows exist but are soft, blue-navy tinted, and negative-spread so they read as a lift under one object rather than a glow around it. The app-shell blueprint background provides atmosphere behind everything without touching content surfaces.

### Shadow Vocabulary
- **Card rest** (`box-shadow: 0 8px 22px rgb(20 48 105 / 0.055)`): the dashboard's standard card; almost invisible, it separates a white card from a white-ish ground.
- **Landed object** (`box-shadow: 0 14px 30px -20px rgb(36 81 197 / 0.35)`): an object that has just arrived (the homepage order card after it lands).
- **Paper ticket** (`box-shadow: 0 10px 24px -16px rgb(18 35 74 / 0.35)`): a printed slip lifted off its panel (the kitchen ticket).
- **Loyalty card** (`box-shadow: 0 22px 48px -30px rgb(16 34 74 / 0.55), 0 2px 6px -2px rgb(16 34 74 / 0.12)`): the real LoyaltyCard's shadow, owned by that component.
- **Focus halo** (`box-shadow: 0 0 0 4px rgb(36 81 197 / 0.2)`): keyboard focus on custom controls such as the checkbox.

### Named Rules
**The Flat Until It Lands Rule.** Surfaces are flat at rest. A shadow is earned by an object that floats (a dialog, a ticket, a card being stamped) or has just arrived; lists, sections and form groups never carry one.

## Shapes

Corners are generous and derived from one base radius (`--radius: 0.75rem`) through the theme scale, so Tailwind's names resolve larger than stock: `rounded-lg` 12px, `rounded-xl` ~17px, `rounded-2xl` ~22px, `rounded-3xl` ~26px. Controls (buttons, inputs, segmented toggles) use xl; chips and small squares use lg; cards use 2xl; large pale panels and the demo menu use 3xl. Pills (`rounded-full`) mark avatars, status dots, badges and step numbers, and the floating or bottom-docked order actions in the dashboard (new-order button, cart bar); in-flow buttons stay rounded.xl.

Borders are 1px Hairline everywhere; emphasis is carried by a 2px blue border (the landed order card) or a 3px top rule (the active stage in the order rail). Dashed rules belong to the paper world: tear lines on the kitchen ticket and delivery radius rings on the map. Chat bubbles keep one tight 4px corner on the speaker's side.

## Components

### Buttons
Solid, bold and thumb-sized; they never look like links.
- **Shape:** gently rounded (rounded.xl, ~17px).
- **Primary:** Pedilo Blue fill, white bold label, 52px tall with 24px side padding for page CTAs, 44px with 16px padding in nav and forms; labels only, no trailing arrow icon (removed by the owner, 2026-11-30).
- **Hover / Focus:** background deepens to Deep Pedilo Blue (`transition-colors`); focus shows a 2px Pedilo Blue outline offset 2px (white outline on the blue band).
- **Ink (secondary step):** Pedilo Ink fill, white label, hovering to Pedilo Blue; used for "next" actions that sit beside an outline "back".
- **Outline:** white, 1px Hairline or Field Line border, Body Ink or Ink label; hover only darkens the border to #8996a9 / #9eb3d8.
- **On blue:** white fill with Ink label, hovering to Soft Blue.
- **Disabled:** 40-60% opacity, or Subtle Slate fill for the demo send button; `cursor: not-allowed`.
- **Press feel:** quantity steppers use the `pedilo-squish` spring (scale 0.82 on active).

### Chips
- **Style:** 1px Hairline border, Muted Slate bold 14px label, rounded.lg, 8px by 14px padding.
- **State:** a pressed filter fills with Pedilo Ink and white text. Add-on chips are Soft Blue with blue semibold text; removed ingredients keep the outline and are struck through in Subtle Slate.

### Cards / Containers
- **Corner Style:** rounded.2xl for cards, rounded.3xl for pale panels and the demo menu.
- **Background:** white on Pale Paper, or Pale Paper on white.
- **Shadow Strategy:** Card rest in the dashboard; none on the homepage except the landed order and the ticket (see Elevation & Depth).
- **Border:** 1px Hairline; internal row dividers in Inner Line.
- **Internal Padding:** 20px, 24px from sm; pale panels 24-40px, the desktop stage panel 40px by 56px.

### Inputs / Fields
- **Style:** white, 1px Field Line border, rounded.xl, 44px tall, 12px side padding, 14px text; label above in Body Ink semibold.
- **Focus:** border turns Pedilo Blue with a 2px ring at 15% blue.
- **Error / Disabled:** error border and ring in Ticket Red at 15%; disabled fields go to a #f6f8fc fill with muted text.
- **Checkbox:** the custom `pedilo-checkbox`: 20px, 7px radius, 1.5px #c3d0e6 border, fills Pedilo Blue with a check that grows from the center.

### Navigation
- **Dashboard:** white bar at 90% with backdrop blur and a Hairline bottom rule; links are 14px semibold Muted Slate, rounded.lg, with Soft Blue background and Deep Blue text when active and Pale Paper on hover. Below 768px a 64px bottom tab bar replaces it, the orders tab raised as a filled square.
- **Homepage:** solid white bar with a Hairline bottom rule, the lowercase "pedilo" wordmark in Sora bold beside the logo, 14px semibold Muted Slate anchors hovering to Ink, and a compact 44px primary button. On mobile the anchors drop to a horizontally scrolling second row.

### Order Card (signature)
The order as Pedilo produces it: white, 16px corners, 2px Pedilo Blue border, a blue 13px header row with the mono order id and the fulfilment mode, the customer name in Sora title, item lines with tabular prices, and a Hairline-separated bold total. It is the "finished" state of every story Pedilo tells.

### Order Journey Rail (homepage)
A six-stage tablist: each tab is a 3px top rule (Pedilo Blue up to the active stage, Ink after it), a mono two-digit step number, and a bold 15px stage name. The active panel is a Pale Paper rounded.3xl panel with the stage text on the left and the real product fragment on the right, entering with a 360ms rise. On mobile it is a numbered vertical timeline.

### Loyalty Card
The real `LoyaltyCard` component, reused as-is. Its look is driven by the business's chosen template through `--lc-*` variables, so it is the one place in the system where a non-Pedilo palette and font may appear; surrounding chrome stays in the Pedilo inks.

### Motion
State transitions are 150-300ms color changes. Entrances rise 6-18px and fade, using `cubic-bezier(0.22, 1, 0.36, 1)` in the product and `cubic-bezier(0.16, 1, 0.3, 1)` on the homepage; springy `cubic-bezier(0.34, 1.56, 0.64, 1)` is reserved for small physical feedback (squish, quantity pop, stamp pop). Animations move only transform and opacity (plus a fading box-shadow halo), play once, and collapse to near-zero under `prefers-reduced-motion`.

## Do's and Don'ts

### Do:
- **Do** build every new surface from the `--pedilo-*` palette: Pedilo Blue for action, Pedilo Ink for text, Pale Paper for ground, Hairline for structure.
- **Do** separate content with 1px Hairline rules and tonal bands before reaching for a box or a shadow.
- **Do** set headings in Sora 600 with tracking between -0.025em and -0.04em, and everything else in Inter Tight.
- **Do** use IBM Plex Mono only for times, order ids, distances and counters; use `tabular-nums` for prices.
- **Do** size touch targets at 44px minimum and primary calls to action at 52px.
- **Do** show the real product (order cards, the menu, the real LoyaltyCard) as the visual on public surfaces.
- **Do** give every interactive element a visible focus state: 2px Pedilo Blue outline offset 2px, or the 4px blue halo on custom controls.
- **Do** add `--mobile-nav-h` to anything fixed to the bottom of a dashboard screen.

### Don't:
- **Don't** introduce a second accent hue; hovers deepen to Deep Pedilo Blue, they do not shift hue.
- **Don't** use green for anything but success, open state, and WhatsApp messages.
- **Don't** put gradients on cards, buttons or text; gradients in the system are atmospheric only: the app-shell washes and 40px grid, the blue scrim over the login photograph, and the map grid inside the delivery illustration.
- **Don't** shadow lists, sections or form groups; shadows belong to objects that float or land, and are always blue-navy tinted with negative spread.
- **Don't** set Sora light or at default tracking, or use Plex Mono for headings or labels.
- **Don't** let the LoyaltyCard's template palette leak into surrounding chrome.
