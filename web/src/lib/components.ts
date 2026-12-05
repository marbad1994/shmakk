/**
 * The component library.
 *
 * Every section here is written against the design system tokens the studio
 * generates (`--color-*`, `--text-*`, `--space-*`, `--radius-*`, `--shadow-*`),
 * so a block dropped into any design picks up that design's palette and type
 * instead of bringing a look of its own. Nothing imports a font, a framework or
 * an image, and nothing runs a script: a block is plain markup plus a style
 * element scoped to its own class prefix.
 *
 * A component is therefore one string, which is what makes the same shape work
 * for the presets below and for whatever someone writes in the creator.
 */

export type ComponentCategory =
  | 'navigation'
  | 'hero'
  | 'features'
  | 'content'
  | 'pricing'
  | 'forms'
  | 'cta'
  | 'footer'
  | 'app';

export interface DesignComponent {
  id: string;
  name: string;
  category: ComponentCategory;
  description: string;
  tags: string[];
  /** Self-contained: markup with its own scoped style element. */
  markup: string;
  /** Set for components someone saved from the creator (server side). */
  mine?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export const CATEGORIES: { id: ComponentCategory; label: string; hint: string }[] = [
  { id: 'navigation', label: 'Navigation', hint: 'Headers, bars and breadcrumbs' },
  { id: 'hero', label: 'Heroes', hint: 'The first screen' },
  { id: 'features', label: 'Features', hint: 'What the product does' },
  { id: 'content', label: 'Content', hint: 'Proof, prose, people, questions' },
  { id: 'pricing', label: 'Pricing', hint: 'Plans and comparisons' },
  { id: 'forms', label: 'Forms', hint: 'Sign in, sign up, contact' },
  { id: 'cta', label: 'Calls to action', hint: 'The last nudge' },
  { id: 'footer', label: 'Footers', hint: 'The end of the page' },
  { id: 'app', label: 'App', hint: 'Panels, tables and states' },
];

export const categoryLabel = (id: ComponentCategory | string) =>
  CATEGORIES.find((c) => c.id === id)?.label ?? 'Other';

interface PresetInput {
  id: string;
  name: string;
  category: ComponentCategory;
  description: string;
  tags?: string[];
  css: string;
  html: string;
}

const block = ({ id, css, html }: PresetInput) =>
  `<style data-shmakk-component="${id}">\n${css.trim()}\n</style>\n${html.trim()}`;

const PRESETS: PresetInput[] = [
  // ---------------------------------------------------------------- navigation
  {
    id: 'nav-bar',
    name: 'Navigation bar',
    category: 'navigation',
    description: 'Mark left, links in the middle, one button on the right.',
    tags: ['header', 'menu', 'links'],
    css: `.sc-nav { border-bottom: 1px solid var(--color-line); background: var(--color-surface); }
.sc-nav__in { display: flex; align-items: center; gap: var(--space-24); max-width: 1180px; margin: 0 auto; padding: var(--space-16) var(--space-24); }
.sc-nav__mark { font: 600 var(--text-h3)/1 var(--font-display); letter-spacing: var(--text-h3-tracking); color: var(--color-ink); text-decoration: none; }
.sc-nav__links { display: flex; gap: var(--space-24); margin-left: auto; list-style: none; padding: 0; }
.sc-nav__links a { font-size: var(--text-small); color: var(--color-ink-dim); text-decoration: none; }
.sc-nav__links a:hover { color: var(--color-ink); }
.sc-nav__cta { font-size: var(--text-small); font-weight: 500; color: var(--color-brand-ink); background: var(--color-brand); border-radius: var(--radius-pill); padding: 10px var(--space-16); text-decoration: none; }
@media (max-width: 720px) { .sc-nav__links { display: none; } }`,
    html: `<header class="sc-nav">
  <div class="sc-nav__in">
    <a class="sc-nav__mark" href="/">Northwind</a>
    <nav aria-label="Main">
      <ul class="sc-nav__links">
        <li><a href="#product">Product</a></li>
        <li><a href="#pricing">Pricing</a></li>
        <li><a href="#docs">Docs</a></li>
      </ul>
    </nav>
    <a class="sc-nav__cta" href="#start">Start free</a>
  </div>
</header>`,
  },
  {
    id: 'nav-app',
    name: 'App top bar',
    category: 'navigation',
    description: 'Product shell header with search and an avatar.',
    tags: ['app', 'toolbar', 'search'],
    css: `.sc-topbar { display: flex; align-items: center; gap: var(--space-16); padding: var(--space-12) var(--space-16); background: var(--color-surface-raised); border-bottom: 1px solid var(--color-line); }
.sc-topbar__mark { font: 600 var(--text-small)/1 var(--font-sans); color: var(--color-ink); }
.sc-topbar__search { flex: 1; max-width: 420px; font: 400 var(--text-small)/1 var(--font-sans); color: var(--color-ink-dim); background: var(--color-surface); border: 1px solid var(--color-line); border-radius: var(--radius-sm); padding: 8px var(--space-12); }
.sc-topbar__avatar { width: 28px; height: 28px; border-radius: var(--radius-pill); background: var(--color-brand); color: var(--color-brand-ink); display: grid; place-items: center; font: 600 var(--text-caption)/1 var(--font-sans); }
.sc-topbar__tabs { display: flex; gap: var(--space-16); margin-left: var(--space-8); }
.sc-topbar__tabs a { font-size: var(--text-small); color: var(--color-ink-dim); text-decoration: none; padding-bottom: 2px; }
.sc-topbar__tabs a[aria-current="page"] { color: var(--color-ink); border-bottom: 2px solid var(--color-brand); }`,
    html: `<div class="sc-topbar">
  <span class="sc-topbar__mark">Northwind</span>
  <nav class="sc-topbar__tabs" aria-label="Sections">
    <a href="#board" aria-current="page">Board</a>
    <a href="#inbox">Inbox</a>
    <a href="#reports">Reports</a>
  </nav>
  <input class="sc-topbar__search" type="search" placeholder="Search everything" aria-label="Search" />
  <span class="sc-topbar__avatar" aria-hidden="true">MB</span>
</div>`,
  },
  {
    id: 'breadcrumb',
    name: 'Breadcrumb trail',
    category: 'navigation',
    description: 'Way back up, for deep pages.',
    tags: ['nav', 'path'],
    css: `.sc-crumb { display: flex; align-items: center; gap: var(--space-8); font-size: var(--text-small); color: var(--color-ink-dim); padding: var(--space-12) 0; }
.sc-crumb a { color: var(--color-ink-dim); text-decoration: none; }
.sc-crumb a:hover { color: var(--color-ink); }
.sc-crumb__sep { color: var(--color-line); }
.sc-crumb [aria-current="page"] { color: var(--color-ink); }`,
    html: `<nav class="sc-crumb" aria-label="Breadcrumb">
  <a href="/">Studio</a><span class="sc-crumb__sep">/</span>
  <a href="/projects">Projects</a><span class="sc-crumb__sep">/</span>
  <a href="/projects/harbour">Harbour</a><span class="sc-crumb__sep">/</span>
  <span aria-current="page">Files</span>
</nav>`,
  },

  // --------------------------------------------------------------------- hero
  {
    id: 'hero-split',
    name: 'Split hero',
    category: 'hero',
    description: 'Copy on the left, a surface panel on the right.',
    tags: ['landing', 'headline'],
    css: `.sc-hero { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: var(--space-48); align-items: center; max-width: 1180px; margin: 0 auto; padding: var(--space-64) var(--space-24); }
.sc-hero__eyebrow { display: inline-flex; align-items: center; gap: var(--space-8); font: 500 var(--text-caption)/1 var(--font-sans); letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-brand); background: color-mix(in oklab, var(--color-brand) 12%, transparent); border-radius: var(--radius-pill); padding: 6px var(--space-12); }
.sc-hero h1 { font: 600 var(--text-display)/var(--text-display-line) var(--font-display); letter-spacing: var(--text-display-tracking); color: var(--color-ink); margin: var(--space-24) 0 var(--space-16); }
.sc-hero p { font-size: var(--text-body); line-height: 1.6; color: var(--color-ink-dim); max-width: 46ch; margin: 0 0 var(--space-32); }
.sc-hero__actions { display: flex; gap: var(--space-12); flex-wrap: wrap; }
.sc-hero__primary { background: var(--color-brand); color: var(--color-brand-ink); border-radius: var(--radius-md); padding: 12px var(--space-24); font-size: var(--text-small); font-weight: 500; text-decoration: none; }
.sc-hero__ghost { border: 1px solid var(--color-line); color: var(--color-ink); border-radius: var(--radius-md); padding: 12px var(--space-24); font-size: var(--text-small); text-decoration: none; }
.sc-hero__panel { aspect-ratio: 4 / 3; border-radius: var(--radius-lg); background: var(--color-surface-raised); border: 1px solid var(--color-line); box-shadow: var(--shadow-lg); display: grid; place-items: center; color: var(--color-ink-dim); font-size: var(--text-small); }
@media (max-width: 860px) { .sc-hero { grid-template-columns: 1fr; padding-top: var(--space-48); } }`,
    html: `<section class="sc-hero">
  <div>
    <span class="sc-hero__eyebrow">New in 4.0</span>
    <h1>Drawings that keep their manners</h1>
    <p>A studio for people who ship interfaces: lay out a screen, keep the tokens honest, and hand the file to whoever builds it next.</p>
    <div class="sc-hero__actions">
      <a class="sc-hero__primary" href="#start">Start a design</a>
      <a class="sc-hero__ghost" href="#tour">Take the tour</a>
    </div>
  </div>
  <div class="sc-hero__panel">Product shot</div>
</section>`,
  },
  {
    id: 'hero-centered',
    name: 'Centered hero',
    category: 'hero',
    description: 'One promise, centered, with a quiet subline.',
    tags: ['landing', 'minimal'],
    css: `.sc-heroc { text-align: center; max-width: 760px; margin: 0 auto; padding: var(--space-64) var(--space-24); }
.sc-heroc h1 { font: 600 var(--text-display)/var(--text-display-line) var(--font-display); letter-spacing: var(--text-display-tracking); color: var(--color-ink); margin: 0 0 var(--space-16); }
.sc-heroc p { font-size: var(--text-body); line-height: 1.6; color: var(--color-ink-dim); margin: 0 auto var(--space-32); max-width: 54ch; }
.sc-heroc__row { display: flex; gap: var(--space-12); justify-content: center; flex-wrap: wrap; }
.sc-heroc__row a { font-size: var(--text-small); font-weight: 500; border-radius: var(--radius-md); padding: 12px var(--space-24); text-decoration: none; }
.sc-heroc__row .primary { background: var(--color-brand); color: var(--color-brand-ink); }
.sc-heroc__row .ghost { color: var(--color-ink); border: 1px solid var(--color-line); }
.sc-heroc__note { margin-top: var(--space-16); font-size: var(--text-caption); color: var(--color-ink-dim); }`,
    html: `<section class="sc-heroc">
  <h1>One file, every screen</h1>
  <p>Write the design once and let the tokens do the arguing. Change a colour in the design system and the whole page follows.</p>
  <div class="sc-heroc__row">
    <a class="primary" href="#start">Open a workspace</a>
    <a class="ghost" href="#docs">Read the docs</a>
  </div>
  <p class="sc-heroc__note">Free while in beta. No card.</p>
</section>`,
  },
  {
    id: 'hero-search',
    name: 'Hero with search',
    category: 'hero',
    description: 'A search field as the main action.',
    tags: ['landing', 'search', 'marketplace'],
    css: `.sc-heros { text-align: center; padding: var(--space-64) var(--space-24); background: var(--color-surface-raised); border-bottom: 1px solid var(--color-line); }
.sc-heros h1 { font: 600 var(--text-h1)/var(--text-h1-line) var(--font-display); color: var(--color-ink); margin: 0 0 var(--space-12); }
.sc-heros p { color: var(--color-ink-dim); font-size: var(--text-body); margin: 0 0 var(--space-32); }
.sc-heros__field { display: flex; gap: var(--space-8); max-width: 560px; margin: 0 auto; }
.sc-heros__field input { flex: 1; font: 400 var(--text-body)/1 var(--font-sans); color: var(--color-ink); background: var(--color-surface); border: 1px solid var(--color-line); border-radius: var(--radius-md); padding: 14px var(--space-16); }
.sc-heros__field button { font: 500 var(--text-small)/1 var(--font-sans); color: var(--color-brand-ink); background: var(--color-brand); border: 0; border-radius: var(--radius-md); padding: 0 var(--space-24); cursor: pointer; }
.sc-heros__tags { display: flex; gap: var(--space-8); justify-content: center; flex-wrap: wrap; margin-top: var(--space-16); }
.sc-heros__tags span { font-size: var(--text-caption); color: var(--color-ink-dim); border: 1px solid var(--color-line); border-radius: var(--radius-pill); padding: 4px var(--space-12); }`,
    html: `<section class="sc-heros">
  <h1>Find the pieces</h1>
  <p>Four hundred blocks, all of them on your tokens.</p>
  <form class="sc-heros__field" onsubmit="return false">
    <input type="search" placeholder="Search blocks, pages, projects" aria-label="Search" />
    <button type="submit">Search</button>
  </form>
  <div class="sc-heros__tags"><span>Heroes</span><span>Pricing</span><span>Dashboards</span><span>Footers</span></div>
</section>`,
  },

  // ----------------------------------------------------------------- features
  {
    id: 'features-three',
    name: 'Three features',
    category: 'features',
    description: 'The classic three column feature row.',
    tags: ['grid', 'benefits'],
    css: `.sc-feat { max-width: 1080px; margin: 0 auto; padding: var(--space-64) var(--space-24); }
.sc-feat__grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-32); }
.sc-feat__item h3 { font: 600 var(--text-h3)/1.3 var(--font-sans); color: var(--color-ink); margin: 0 0 var(--space-8); }
.sc-feat__item p { font-size: var(--text-small); line-height: 1.6; color: var(--color-ink-dim); margin: 0; }
.sc-feat__icon { width: 36px; height: 36px; border-radius: var(--radius-sm); display: grid; place-items: center; margin-bottom: var(--space-16); color: var(--color-brand); background: color-mix(in oklab, var(--color-brand) 14%, transparent); }
@media (max-width: 780px) { .sc-feat__grid { grid-template-columns: 1fr; gap: var(--space-24); } }`,
    html: `<section class="sc-feat">
  <div class="sc-feat__grid">
    <div class="sc-feat__item">
      <div class="sc-feat__icon">1</div>
      <h3>Tokens first</h3>
      <p>Colour, type and spacing come from one file. Editing it moves the whole page, not one box.</p>
    </div>
    <div class="sc-feat__item">
      <div class="sc-feat__icon">2</div>
      <h3>Blocks you can read</h3>
      <p>Every section is plain markup. Nothing is compiled, so what you drop in is what ships.</p>
    </div>
    <div class="sc-feat__item">
      <div class="sc-feat__icon">3</div>
      <h3>Versions kept</h3>
      <p>Each edit lands as a step you can diff, restore or branch away from.</p>
    </div>
  </div>
</section>`,
  },
  {
    id: 'features-rows',
    name: 'Alternating rows',
    category: 'features',
    description: 'Text and panel taking turns down the page.',
    tags: ['grid', 'story'],
    css: `.sc-rows { display: grid; gap: var(--space-64); max-width: 1080px; margin: 0 auto; padding: var(--space-64) var(--space-24); }
.sc-rows__row { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-48); align-items: center; }
.sc-rows__row:nth-child(even) .sc-rows__panel { order: -1; }
.sc-rows h2 { font: 600 var(--text-h2)/var(--text-h2-line) var(--font-display); color: var(--color-ink); margin: 0 0 var(--space-12); }
.sc-rows p { font-size: var(--text-small); line-height: 1.65; color: var(--color-ink-dim); margin: 0; }
.sc-rows__panel { aspect-ratio: 16 / 10; border-radius: var(--radius-lg); background: var(--color-surface-raised); border: 1px solid var(--color-line); }
@media (max-width: 820px) { .sc-rows__row { grid-template-columns: 1fr; } .sc-rows__row:nth-child(even) .sc-rows__panel { order: 0; } }`,
    html: `<section class="sc-rows">
  <div class="sc-rows__row">
    <div>
      <h2>Lay it out, then leave it alone</h2>
      <p>Snap alignment does the tidy work while you drag, so the grid stays a grid without a second pass.</p>
    </div>
    <div class="sc-rows__panel"></div>
  </div>
  <div class="sc-rows__row">
    <div>
      <h2>Hand over the same file</h2>
      <p>There is no export step. The page in the studio is the page in the repository.</p>
    </div>
    <div class="sc-rows__panel"></div>
  </div>
</section>`,
  },
  {
    id: 'features-list',
    name: 'Checklist panel',
    category: 'features',
    description: 'A short list of what is included.',
    tags: ['list', 'plan'],
    css: `.sc-check { max-width: 560px; padding: var(--space-32); border: 1px solid var(--color-line); border-radius: var(--radius-lg); background: var(--color-surface-raised); }
.sc-check h3 { font: 600 var(--text-h3)/1.3 var(--font-sans); color: var(--color-ink); margin: 0 0 var(--space-16); }
.sc-check ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-12); }
.sc-check li { display: flex; gap: var(--space-12); font-size: var(--text-small); color: var(--color-ink); line-height: 1.5; }
.sc-check li::before { content: ""; flex: 0 0 18px; height: 18px; margin-top: 2px; border-radius: var(--radius-pill); background: color-mix(in oklab, var(--color-ok) 18%, transparent); border: 1px solid color-mix(in oklab, var(--color-ok) 45%, transparent); }
.sc-check__muted { color: var(--color-ink-dim); }`,
    html: `<div class="sc-check">
  <h3>What is in the box</h3>
  <ul>
    <li>Unlimited designs and pages</li>
    <li>Design tokens with light and dark values</li>
    <li>Version history and branches</li>
    <li class="sc-check__muted">Single sign on <span>(Team only)</span></li>
  </ul>
</div>`,
  },

  // ------------------------------------------------------------------ content
  {
    id: 'testimonial',
    name: 'Testimonial',
    category: 'content',
    description: 'One quote, one face, a name that means something.',
    tags: ['quote', 'proof'],
    css: `.sc-quote { max-width: 760px; margin: 0 auto; padding: var(--space-48) var(--space-24); }
.sc-quote blockquote { margin: 0; font: 500 var(--text-h2)/1.35 var(--font-display); color: var(--color-ink); letter-spacing: -0.01em; }
.sc-quote figure { margin: 0; }
.sc-quote figcaption { display: flex; align-items: center; gap: var(--space-12); margin-top: var(--space-24); }
.sc-quote__face { width: 40px; height: 40px; border-radius: var(--radius-pill); background: var(--color-brand); color: var(--color-brand-ink); display: grid; place-items: center; font: 600 var(--text-small)/1 var(--font-sans); }
.sc-quote__who { font-size: var(--text-small); color: var(--color-ink); }
.sc-quote__where { font-size: var(--text-caption); color: var(--color-ink-dim); }`,
    html: `<figure class="sc-quote">
  <blockquote>A studio that respects the file. We stopped keeping two copies of every screen the week we moved in.</blockquote>
  <figcaption>
    <span class="sc-quote__face" aria-hidden="true">AH</span>
    <span>
      <span class="sc-quote__who">Alva Hedin</span><br />
      <span class="sc-quote__where">Design lead, Northwind</span>
    </span>
  </figcaption>
</figure>`,
  },
  {
    id: 'logo-wall',
    name: 'Logo wall',
    category: 'content',
    description: 'Wordmarks as proof, on a quiet strip.',
    tags: ['proof', 'clients'],
    css: `.sc-wall { padding: var(--space-32) var(--space-24); border-block: 1px solid var(--color-line); }
.sc-wall__label { text-align: center; font: 500 var(--text-caption)/1 var(--font-sans); letter-spacing: 0.1em; text-transform: uppercase; color: var(--color-ink-dim); margin: 0 0 var(--space-24); }
.sc-wall__row { display: flex; flex-wrap: wrap; gap: var(--space-32); justify-content: center; align-items: center; }
.sc-wall__row span { font: 600 var(--text-h3)/1 var(--font-display); color: var(--color-ink-dim); opacity: 0.75; letter-spacing: -0.02em; }`,
    html: `<div class="sc-wall">
  <p class="sc-wall__label">Used by teams at</p>
  <div class="sc-wall__row"><span>Harbour</span><span>Kestrel</span><span>Lund &amp; Co</span><span>Pinewood</span><span>Ost</span></div>
</div>`,
  },
  {
    id: 'stats-band',
    name: 'Stats band',
    category: 'content',
    description: 'Three numbers with their labels.',
    tags: ['numbers', 'proof'],
    css: `.sc-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-24); max-width: 900px; margin: 0 auto; padding: var(--space-48) var(--space-24); text-align: center; }
.sc-stats__n { font: 600 var(--text-h1)/1 var(--font-display); color: var(--color-ink); letter-spacing: -0.02em; }
.sc-stats__l { font-size: var(--text-small); color: var(--color-ink-dim); margin-top: var(--space-8); }
@media (max-width: 640px) { .sc-stats { grid-template-columns: 1fr; } }`,
    html: `<div class="sc-stats">
  <div><div class="sc-stats__n">12&nbsp;400</div><div class="sc-stats__l">pages shipped</div></div>
  <div><div class="sc-stats__n">94%</div><div class="sc-stats__l">of teams keep the tokens</div></div>
  <div><div class="sc-stats__n">1 file</div><div class="sc-stats__l">per design</div></div>
</div>`,
  },
  {
    id: 'faq',
    name: 'Questions',
    category: 'content',
    description: 'Folded answers that open without a script.',
    tags: ['faq', 'details'],
    css: `.sc-faq { max-width: 720px; margin: 0 auto; padding: var(--space-64) var(--space-24); }
.sc-faq h2 { font: 600 var(--text-h2)/var(--text-h2-line) var(--font-display); color: var(--color-ink); margin: 0 0 var(--space-24); }
.sc-faq details { border-top: 1px solid var(--color-line); padding: var(--space-16) 0; }
.sc-faq summary { cursor: pointer; font: 500 var(--text-body)/1.4 var(--font-sans); color: var(--color-ink); list-style: none; display: flex; justify-content: space-between; gap: var(--space-16); }
.sc-faq summary::-webkit-details-marker { display: none; }
.sc-faq summary::after { content: "+"; color: var(--color-ink-dim); }
.sc-faq details[open] summary::after { content: "–"; }
.sc-faq p { font-size: var(--text-small); line-height: 1.65; color: var(--color-ink-dim); margin: var(--space-12) 0 0; }`,
    html: `<section class="sc-faq">
  <h2>Questions people ask</h2>
  <details open>
    <summary>Do I need the design system before I start?</summary>
    <p>No. A design opens with a default set of tokens and you edit them as you go; the pieces already refer to them.</p>
  </details>
  <details>
    <summary>What happens to a block I insert?</summary>
    <p>It lands in the page as markup, with its own scoped style. It is yours to edit and it shows up in the version history.</p>
  </details>
  <details>
    <summary>Can I bring my own components?</summary>
    <p>Yes. The creator takes markup, previews it on your tokens and keeps it in the library for the next design.</p>
  </details>
</section>`,
  },
  {
    id: 'team-grid',
    name: 'People',
    category: 'content',
    description: 'Portrait cards for the people behind the thing.',
    tags: ['team', 'about'],
    css: `.sc-team { max-width: 1000px; margin: 0 auto; padding: var(--space-64) var(--space-24); }
.sc-team__grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-24); }
.sc-team__p { text-align: left; }
.sc-team__face { aspect-ratio: 1; border-radius: var(--radius-md); background: var(--color-surface-raised); border: 1px solid var(--color-line); margin-bottom: var(--space-12); }
.sc-team__n { font: 500 var(--text-small)/1.4 var(--font-sans); color: var(--color-ink); }
.sc-team__r { font-size: var(--text-caption); color: var(--color-ink-dim); }
@media (max-width: 780px) { .sc-team__grid { grid-template-columns: repeat(2, 1fr); } }`,
    html: `<section class="sc-team">
  <div class="sc-team__grid">
    <div class="sc-team__p"><div class="sc-team__face"></div><div class="sc-team__n">Alva Hedin</div><div class="sc-team__r">Design</div></div>
    <div class="sc-team__p"><div class="sc-team__face"></div><div class="sc-team__n">Bo Ek</div><div class="sc-team__r">Engineering</div></div>
    <div class="sc-team__p"><div class="sc-team__face"></div><div class="sc-team__n">Cleo Ram</div><div class="sc-team__r">Research</div></div>
    <div class="sc-team__p"><div class="sc-team__face"></div><div class="sc-team__n">Dan Ohl</div><div class="sc-team__r">Support</div></div>
  </div>
</section>`,
  },

  // ------------------------------------------------------------------ pricing
  {
    id: 'pricing-three',
    name: 'Three plans',
    category: 'pricing',
    description: 'Middle plan marked as the one to take.',
    tags: ['plans', 'tiers'],
    css: `.sc-plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-24); max-width: 1040px; margin: 0 auto; padding: var(--space-64) var(--space-24); align-items: start; }
.sc-plan { border: 1px solid var(--color-line); border-radius: var(--radius-lg); padding: var(--space-24); background: var(--color-surface); display: grid; gap: var(--space-16); }
.sc-plan--lead { background: var(--color-surface-raised); box-shadow: var(--shadow-md); border-color: color-mix(in oklab, var(--color-brand) 45%, var(--color-line)); }
.sc-plan__badge { justify-self: start; font: 500 var(--text-caption)/1 var(--font-sans); letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-brand); }
.sc-plan__n { font: 500 var(--text-small)/1 var(--font-sans); color: var(--color-ink); }
.sc-plan__p { font: 600 var(--text-h2)/1 var(--font-display); color: var(--color-ink); }
.sc-plan__p small { font: 400 var(--text-caption)/1 var(--font-sans); color: var(--color-ink-dim); }
.sc-plan ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-8); font-size: var(--text-small); color: var(--color-ink-dim); }
.sc-plan a { text-align: center; font-size: var(--text-small); font-weight: 500; border-radius: var(--radius-md); padding: 10px var(--space-16); text-decoration: none; border: 1px solid var(--color-line); color: var(--color-ink); }
.sc-plan--lead a { background: var(--color-brand); color: var(--color-brand-ink); border-color: transparent; }
@media (max-width: 860px) { .sc-plans { grid-template-columns: 1fr; } }`,
    html: `<section class="sc-plans">
  <div class="sc-plan">
    <span class="sc-plan__n">Studio</span>
    <span class="sc-plan__p">€0 <small>/ forever</small></span>
    <ul><li>One design</li><li>Tokens and pages</li><li>Community support</li></ul>
    <a href="#start">Start free</a>
  </div>
  <div class="sc-plan sc-plan--lead">
    <span class="sc-plan__badge">Most taken</span>
    <span class="sc-plan__n">Practice</span>
    <span class="sc-plan__p">€24 <small>/ month</small></span>
    <ul><li>Unlimited designs</li><li>Version history and branches</li><li>Component library</li><li>Email support</li></ul>
    <a href="#start">Choose Practice</a>
  </div>
  <div class="sc-plan">
    <span class="sc-plan__n">Team</span>
    <span class="sc-plan__p">€79 <small>/ month</small></span>
    <ul><li>Everything in Practice</li><li>Shared library</li><li>Single sign on</li></ul>
    <a href="#talk">Talk to us</a>
  </div>
</section>`,
  },
  {
    id: 'pricing-compare',
    name: 'Plan comparison',
    category: 'pricing',
    description: 'A table for people who want the detail.',
    tags: ['table', 'plans'],
    css: `.sc-cmp { max-width: 820px; margin: 0 auto; padding: var(--space-48) var(--space-24); }
.sc-cmp table { width: 100%; border-collapse: collapse; font-size: var(--text-small); }
.sc-cmp th, .sc-cmp td { text-align: left; padding: var(--space-12) var(--space-8); border-bottom: 1px solid var(--color-line); }
.sc-cmp thead th { font-weight: 500; color: var(--color-ink-dim); font-size: var(--text-caption); text-transform: uppercase; letter-spacing: 0.06em; }
.sc-cmp td { color: var(--color-ink); }
.sc-cmp td:not(:first-child), .sc-cmp th:not(:first-child) { text-align: center; width: 120px; }
.sc-cmp .yes { color: var(--color-ok); }
.sc-cmp .no { color: var(--color-ink-dim); }`,
    html: `<div class="sc-cmp">
  <table>
    <thead><tr><th>Feature</th><th>Practice</th><th>Team</th></tr></thead>
    <tbody>
      <tr><td>Designs</td><td>Unlimited</td><td>Unlimited</td></tr>
      <tr><td>Version history</td><td class="yes">Yes</td><td class="yes">Yes</td></tr>
      <tr><td>Shared library</td><td class="no">—</td><td class="yes">Yes</td></tr>
      <tr><td>Single sign on</td><td class="no">—</td><td class="yes">Yes</td></tr>
    </tbody>
  </table>
</div>`,
  },

  // -------------------------------------------------------------------- forms
  {
    id: 'form-signin',
    name: 'Sign in',
    category: 'forms',
    description: 'Email, password, one button.',
    tags: ['auth', 'login'],
    css: `.sc-signin { max-width: 380px; margin: 0 auto; padding: var(--space-32); border: 1px solid var(--color-line); border-radius: var(--radius-lg); background: var(--color-surface-raised); box-shadow: var(--shadow-sm); }
.sc-signin h2 { font: 600 var(--text-h3)/1.3 var(--font-sans); color: var(--color-ink); margin: 0 0 var(--space-8); }
.sc-signin p { font-size: var(--text-small); color: var(--color-ink-dim); margin: 0 0 var(--space-24); }
.sc-signin label { display: block; font-size: var(--text-caption); color: var(--color-ink-dim); margin-bottom: 6px; }
.sc-signin input { width: 100%; box-sizing: border-box; font: 400 var(--text-small)/1 var(--font-sans); color: var(--color-ink); background: var(--color-surface); border: 1px solid var(--color-line); border-radius: var(--radius-sm); padding: 10px var(--space-12); margin-bottom: var(--space-16); }
.sc-signin button { width: 100%; font: 500 var(--text-small)/1 var(--font-sans); color: var(--color-brand-ink); background: var(--color-brand); border: 0; border-radius: var(--radius-sm); padding: 11px; cursor: pointer; }
.sc-signin__alt { text-align: center; font-size: var(--text-caption); color: var(--color-ink-dim); margin-top: var(--space-16); }
.sc-signin__alt a { color: var(--color-brand); text-decoration: none; }`,
    html: `<form class="sc-signin" onsubmit="return false">
  <h2>Welcome back</h2>
  <p>Sign in to pick up where the last screen left off.</p>
  <label for="si-email">Email</label>
  <input id="si-email" type="email" autocomplete="email" placeholder="you@studio.com" />
  <label for="si-pass">Password</label>
  <input id="si-pass" type="password" autocomplete="current-password" placeholder="…" />
  <button type="submit">Sign in</button>
  <p class="sc-signin__alt">No account? <a href="#join">Make one</a></p>
</form>`,
  },
  {
    id: 'form-contact',
    name: 'Contact form',
    category: 'forms',
    description: 'Two columns of fields and a real label on each.',
    tags: ['form', 'enquiry'],
    css: `.sc-form { max-width: 560px; margin: 0 auto; padding: var(--space-32) 0; display: grid; gap: var(--space-16); }
.sc-form__row { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-16); }
.sc-form label { display: block; font-size: var(--text-caption); color: var(--color-ink-dim); margin-bottom: 6px; }
.sc-form input, .sc-form textarea { width: 100%; box-sizing: border-box; font: 400 var(--text-small)/1.5 var(--font-sans); color: var(--color-ink); background: var(--color-surface); border: 1px solid var(--color-line); border-radius: var(--radius-sm); padding: 10px var(--space-12); resize: vertical; }
.sc-form button { justify-self: start; font: 500 var(--text-small)/1 var(--font-sans); color: var(--color-brand-ink); background: var(--color-brand); border: 0; border-radius: var(--radius-md); padding: 12px var(--space-24); cursor: pointer; }
.sc-form__hint { font-size: var(--text-caption); color: var(--color-ink-dim); }
@media (max-width: 560px) { .sc-form__row { grid-template-columns: 1fr; } }`,
    html: `<form class="sc-form" onsubmit="return false">
  <div class="sc-form__row">
    <div><label for="cf-name">Name</label><input id="cf-name" autocomplete="name" placeholder="Alva Hedin" /></div>
    <div><label for="cf-mail">Email</label><input id="cf-mail" type="email" autocomplete="email" placeholder="alva@studio.com" /></div>
  </div>
  <div><label for="cf-subject">Subject</label><input id="cf-subject" placeholder="A shop that needs a face" /></div>
  <div><label for="cf-msg">Message</label><textarea id="cf-msg" rows="5" placeholder="What are you building?"></textarea></div>
  <button type="submit">Send it</button>
  <span class="sc-form__hint">Answered within a working day.</span>
</form>`,
  },
  {
    id: 'form-newsletter',
    name: 'Newsletter strip',
    category: 'forms',
    description: 'One field, inline, no fuss.',
    tags: ['email', 'subscribe'],
    css: `.sc-news { display: flex; align-items: center; gap: var(--space-16); flex-wrap: wrap; justify-content: space-between; padding: var(--space-24); border-radius: var(--radius-lg); background: var(--color-surface-raised); border: 1px solid var(--color-line); }
.sc-news__copy { font-size: var(--text-small); color: var(--color-ink); }
.sc-news__copy span { display: block; color: var(--color-ink-dim); font-size: var(--text-caption); margin-top: 2px; }
.sc-news form { display: flex; gap: var(--space-8); }
.sc-news input { font: 400 var(--text-small)/1 var(--font-sans); color: var(--color-ink); background: var(--color-surface); border: 1px solid var(--color-line); border-radius: var(--radius-sm); padding: 10px var(--space-12); min-width: 220px; }
.sc-news button { font: 500 var(--text-small)/1 var(--font-sans); color: var(--color-brand-ink); background: var(--color-brand); border: 0; border-radius: var(--radius-sm); padding: 10px var(--space-16); cursor: pointer; }`,
    html: `<div class="sc-news">
  <p class="sc-news__copy">Notes from the studio<span>One letter a month, never a launch blast.</span></p>
  <form onsubmit="return false">
    <input type="email" placeholder="you@studio.com" aria-label="Email" />
    <button type="submit">Join</button>
  </form>
</div>`,
  },

  // ---------------------------------------------------------------------- CTA
  {
    id: 'cta-banner',
    name: 'Closing banner',
    category: 'cta',
    description: 'The last nudge, on brand colour.',
    tags: ['cta', 'closing'],
    css: `.sc-cta { display: flex; align-items: center; justify-content: space-between; gap: var(--space-32); flex-wrap: wrap; padding: var(--space-32); border-radius: var(--radius-lg); background: var(--color-brand); color: var(--color-brand-ink); }
.sc-cta h2 { font: 600 var(--text-h2)/1.25 var(--font-display); margin: 0; }
.sc-cta p { margin: var(--space-8) 0 0; font-size: var(--text-small); opacity: 0.85; }
.sc-cta a { font: 500 var(--text-small)/1 var(--font-sans); background: var(--color-brand-ink); color: var(--color-brand); border-radius: var(--radius-md); padding: 12px var(--space-24); text-decoration: none; white-space: nowrap; }`,
    html: `<section class="sc-cta">
  <div>
    <h2>Two windows, one file</h2>
    <p>Start the next screen in the studio and keep the tokens honest from the first box.</p>
  </div>
  <a href="#start">Open the studio</a>
</section>`,
  },
  {
    id: 'cta-split',
    name: 'Split CTA',
    category: 'cta',
    description: 'Quiet copy with two ways forward.',
    tags: ['cta', 'choice'],
    css: `.sc-ctas { display: grid; grid-template-columns: 1.2fr auto; align-items: center; gap: var(--space-24); padding: var(--space-32); border: 1px solid var(--color-line); border-radius: var(--radius-lg); }
.sc-ctas h2 { font: 600 var(--text-h3)/1.3 var(--font-sans); color: var(--color-ink); margin: 0; }
.sc-ctas p { font-size: var(--text-small); color: var(--color-ink-dim); margin: var(--space-8) 0 0; }
.sc-ctas__row { display: flex; gap: var(--space-12); }
.sc-ctas__row a { font-size: var(--text-small); font-weight: 500; border-radius: var(--radius-md); padding: 11px var(--space-16); text-decoration: none; }
.sc-ctas__row .primary { background: var(--color-brand); color: var(--color-brand-ink); }
.sc-ctas__row .ghost { border: 1px solid var(--color-line); color: var(--color-ink); }
@media (max-width: 700px) { .sc-ctas { grid-template-columns: 1fr; } }`,
    html: `<section class="sc-ctas">
  <div>
    <h2>Bring your own page</h2>
    <p>Drop a live URL in and work on a copy of the real thing.</p>
  </div>
  <div class="sc-ctas__row">
    <a class="primary" href="#capture">Capture a page</a>
    <a class="ghost" href="#example">See an example</a>
  </div>
</section>`,
  },

  // ------------------------------------------------------------------- footer
  {
    id: 'footer-columns',
    name: 'Footer, four columns',
    category: 'footer',
    description: 'Sitemap, contact and the small print.',
    tags: ['footer', 'links', 'legal'],
    css: `.sc-foot { border-top: 1px solid var(--color-line); padding: var(--space-48) var(--space-24) var(--space-32); }
.sc-foot__grid { display: grid; grid-template-columns: 1.4fr repeat(3, 1fr); gap: var(--space-32); max-width: 1080px; margin: 0 auto; }
.sc-foot__mark { font: 600 var(--text-h3)/1 var(--font-display); color: var(--color-ink); }
.sc-foot p { font-size: var(--text-caption); color: var(--color-ink-dim); margin: var(--space-12) 0 0; max-width: 30ch; line-height: 1.6; }
.sc-foot h3 { font: 500 var(--text-caption)/1 var(--font-sans); letter-spacing: 0.08em; text-transform: uppercase; color: var(--color-ink-dim); margin: 0 0 var(--space-12); }
.sc-foot ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-8); }
.sc-foot li a { font-size: var(--text-small); color: var(--color-ink); text-decoration: none; }
.sc-foot li a:hover { color: var(--color-brand); }
.sc-foot__base { max-width: 1080px; margin: var(--space-32) auto 0; padding-top: var(--space-16); border-top: 1px solid var(--color-line); font-size: var(--text-caption); color: var(--color-ink-dim); display: flex; justify-content: space-between; gap: var(--space-16); flex-wrap: wrap; }
@media (max-width: 780px) { .sc-foot__grid { grid-template-columns: 1fr 1fr; } }`,
    html: `<footer class="sc-foot">
  <div class="sc-foot__grid">
    <div>
      <div class="sc-foot__mark">Northwind</div>
      <p>A design studio on the coast, making screens that survive contact with a build.</p>
    </div>
    <div><h3>Product</h3><ul><li><a href="#studio">Studio</a></li><li><a href="#library">Library</a></li><li><a href="#pricing">Pricing</a></li></ul></div>
    <div><h3>Studio</h3><ul><li><a href="#about">About</a></li><li><a href="#notes">Notes</a></li><li><a href="#jobs">Work here</a></li></ul></div>
    <div><h3>Contact</h3><ul><li><a href="#mail">hello@northwind.se</a></li><li><a href="#press">Press</a></li></ul></div>
  </div>
  <div class="sc-foot__base"><span>© 2026 Northwind</span><span>Privacy · Terms</span></div>
</footer>`,
  },
  {
    id: 'footer-minimal',
    name: 'Footer, minimal',
    category: 'footer',
    description: 'A line, a mark, and out.',
    tags: ['footer', 'small'],
    css: `.sc-fmin { display: flex; align-items: center; justify-content: space-between; gap: var(--space-16); flex-wrap: wrap; padding: var(--space-24); border-top: 1px solid var(--color-line); font-size: var(--text-caption); color: var(--color-ink-dim); }
.sc-fmin nav { display: flex; gap: var(--space-16); }
.sc-fmin a { color: var(--color-ink-dim); text-decoration: none; }
.sc-fmin a:hover { color: var(--color-ink); }`,
    html: `<footer class="sc-fmin">
  <span>Northwind studio</span>
  <nav aria-label="Footer"><a href="#privacy">Privacy</a><a href="#terms">Terms</a><a href="#mail">Email</a></nav>
</footer>`,
  },

  // ---------------------------------------------------------------------- app
  {
    id: 'app-stats',
    name: 'Metric cards',
    category: 'app',
    description: 'Three numbers with trend and label.',
    tags: ['dashboard', 'kpi'],
    css: `.sc-kpi { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-16); }
.sc-kpi__card { border: 1px solid var(--color-line); border-radius: var(--radius-md); background: var(--color-surface-raised); padding: var(--space-16); }
.sc-kpi__l { font-size: var(--text-caption); color: var(--color-ink-dim); }
.sc-kpi__n { font: 600 var(--text-h2)/1.2 var(--font-display); color: var(--color-ink); margin-top: var(--space-8); }
.sc-kpi__d { font-size: var(--text-caption); margin-top: var(--space-8); }
.sc-kpi__d.up { color: var(--color-ok); }
.sc-kpi__d.down { color: var(--color-danger); }
@media (max-width: 700px) { .sc-kpi { grid-template-columns: 1fr; } }`,
    html: `<div class="sc-kpi">
  <div class="sc-kpi__card"><div class="sc-kpi__l">Open designs</div><div class="sc-kpi__n">18</div><div class="sc-kpi__d up">+3 this week</div></div>
  <div class="sc-kpi__card"><div class="sc-kpi__l">Pages shipped</div><div class="sc-kpi__n">142</div><div class="sc-kpi__d up">+11%</div></div>
  <div class="sc-kpi__card"><div class="sc-kpi__l">Blocks reused</div><div class="sc-kpi__n">64%</div><div class="sc-kpi__d down">−4%</div></div>
</div>`,
  },
  {
    id: 'app-table',
    name: 'Data table',
    category: 'app',
    description: 'Rows with a status pill per line.',
    tags: ['table', 'list', 'rows'],
    css: `.sc-tbl { border: 1px solid var(--color-line); border-radius: var(--radius-md); overflow: hidden; background: var(--color-surface-raised); }
.sc-tbl table { width: 100%; border-collapse: collapse; font-size: var(--text-small); }
.sc-tbl th { text-align: left; font: 500 var(--text-caption)/1 var(--font-sans); letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-ink-dim); padding: var(--space-12) var(--space-16); border-bottom: 1px solid var(--color-line); }
.sc-tbl td { padding: var(--space-12) var(--space-16); border-bottom: 1px solid var(--color-line); color: var(--color-ink); }
.sc-tbl tr:last-child td { border-bottom: 0; }
.sc-tbl__pill { display: inline-block; font-size: var(--text-caption); border-radius: var(--radius-pill); padding: 3px 10px; }
.sc-tbl__pill.ok { color: var(--color-ok); background: color-mix(in oklab, var(--color-ok) 14%, transparent); }
.sc-tbl__pill.wait { color: var(--color-warn); background: color-mix(in oklab, var(--color-warn) 16%, transparent); }
.sc-tbl__pill.stop { color: var(--color-danger); background: color-mix(in oklab, var(--color-danger) 14%, transparent); }`,
    html: `<div class="sc-tbl">
  <table>
    <thead><tr><th>Project</th><th>Owner</th><th>Updated</th><th>State</th></tr></thead>
    <tbody>
      <tr><td>Harbour</td><td>Alva</td><td>2h ago</td><td><span class="sc-tbl__pill ok">Live</span></td></tr>
      <tr><td>Kestrel</td><td>Bo</td><td>Yesterday</td><td><span class="sc-tbl__pill wait">Review</span></td></tr>
      <tr><td>Pinewood</td><td>Cleo</td><td>3 days</td><td><span class="sc-tbl__pill stop">Blocked</span></td></tr>
    </tbody>
  </table>
</div>`,
  },
  {
    id: 'app-empty',
    name: 'Empty state',
    category: 'app',
    description: 'Nothing yet, and the way out of it.',
    tags: ['empty', 'state'],
    css: `.sc-empty { text-align: center; padding: var(--space-48) var(--space-24); border: 1px dashed var(--color-line); border-radius: var(--radius-lg); background: var(--color-surface); }
.sc-empty__mark { width: 44px; height: 44px; margin: 0 auto var(--space-16); border-radius: var(--radius-md); background: var(--color-surface-raised); border: 1px solid var(--color-line); display: grid; place-items: center; color: var(--color-ink-dim); font-size: var(--text-h3); }
.sc-empty h3 { font: 600 var(--text-h3)/1.3 var(--font-sans); color: var(--color-ink); margin: 0 0 var(--space-8); }
.sc-empty p { font-size: var(--text-small); color: var(--color-ink-dim); margin: 0 auto var(--space-24); max-width: 40ch; line-height: 1.6; }
.sc-empty a { font: 500 var(--text-small)/1 var(--font-sans); color: var(--color-brand-ink); background: var(--color-brand); border-radius: var(--radius-md); padding: 11px var(--space-16); text-decoration: none; }`,
    html: `<div class="sc-empty">
  <div class="sc-empty__mark" aria-hidden="true">+</div>
  <h3>No pages yet</h3>
  <p>Designs start empty. Add a page, or capture one from a live site and work on the copy.</p>
  <a href="#new">Add the first page</a>
</div>`,
  },
  {
    id: 'app-settings',
    name: 'Settings card',
    category: 'app',
    description: 'A titled panel with switch rows.',
    tags: ['settings', 'preferences', 'toggle'],
    css: `.sc-set { border: 1px solid var(--color-line); border-radius: var(--radius-lg); background: var(--color-surface-raised); overflow: hidden; }
.sc-set__head { padding: var(--space-16) var(--space-24); border-bottom: 1px solid var(--color-line); }
.sc-set__head h3 { font: 500 var(--text-small)/1.4 var(--font-sans); color: var(--color-ink); margin: 0; }
.sc-set__head p { font-size: var(--text-caption); color: var(--color-ink-dim); margin: 4px 0 0; }
.sc-set__row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-16); padding: var(--space-16) var(--space-24); border-bottom: 1px solid var(--color-line); }
.sc-set__row:last-child { border-bottom: 0; }
.sc-set__t { font-size: var(--text-small); color: var(--color-ink); }
.sc-set__d { font-size: var(--text-caption); color: var(--color-ink-dim); margin-top: 2px; }
.sc-set__sw { flex: 0 0 auto; width: 40px; height: 22px; border-radius: var(--radius-pill); background: var(--color-line); position: relative; }
.sc-set__sw[aria-checked="true"] { background: var(--color-brand); }
.sc-set__sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--color-surface); transition: left 120ms ease; }
.sc-set__sw[aria-checked="true"]::after { left: 21px; }`,
    html: `<section class="sc-set" aria-label="Notifications">
  <div class="sc-set__head"><h3>Notifications</h3><p>What reaches the phone.</p></div>
  <div class="sc-set__row">
    <div><div class="sc-set__t">Runs finishing</div><div class="sc-set__d">A message when a design run ends.</div></div>
    <button class="sc-set__sw" role="switch" aria-checked="true" aria-label="Runs finishing"></button>
  </div>
  <div class="sc-set__row">
    <div><div class="sc-set__t">Weekly digest</div><div class="sc-set__d">One letter, Monday morning.</div></div>
    <button class="sc-set__sw" role="switch" aria-checked="false" aria-label="Weekly digest"></button>
  </div>
</section>`,
  },
  {
    id: 'app-tabs',
    name: 'Tab bar with panel',
    category: 'app',
    description: 'Switchable sections without a script.',
    tags: ['tabs', 'radio'],
    css: `.sc-tabs { border: 1px solid var(--color-line); border-radius: var(--radius-md); background: var(--color-surface-raised); }
.sc-tabs__bar { display: flex; gap: 2px; padding: var(--space-8); border-bottom: 1px solid var(--color-line); }
.sc-tabs__bar label { font: 500 var(--text-caption)/1 var(--font-sans); color: var(--color-ink-dim); padding: 8px var(--space-12); border-radius: var(--radius-sm); cursor: pointer; }
.sc-tabs input { position: absolute; opacity: 0; pointer-events: none; }
.sc-tabs__panel { display: none; padding: var(--space-16); font-size: var(--text-small); color: var(--color-ink-dim); line-height: 1.6; }
.sc-tabs input:checked + label { background: var(--color-surface); color: var(--color-ink); box-shadow: var(--shadow-sm); }
.sc-tabs input:checked ~ .sc-tabs__panel { display: block; }`,
    html: `<div class="sc-tabs"><div class="sc-tabs__bar">
  <input id="t1" type="radio" name="sc-tabs" checked />
  <label for="t1">Overview</label>
  <input id="t2" type="radio" name="sc-tabs" />
  <label for="t2">History</label>
  <div class="sc-tabs__panel">Everything about this design in one place, with the file list first.</div>
  <div class="sc-tabs__panel">Each save is a step. Restore one, or branch away from it.</div>
</div></div>`,
  },
  {
    id: 'app-notice',
    name: 'Inline notice',
    category: 'app',
    description: 'A tinted strip for a state that needs words.',
    tags: ['alert', 'banner', 'state'],
    css: `.sc-note { display: flex; gap: var(--space-12); align-items: flex-start; padding: var(--space-16); border-radius: var(--radius-md); border: 1px solid color-mix(in oklab, var(--color-warn) 40%, var(--color-line)); background: color-mix(in oklab, var(--color-warn) 12%, var(--color-surface)); }
.sc-note__mark { flex: 0 0 auto; width: 18px; height: 18px; border-radius: 50%; display: grid; place-items: center; background: var(--color-warn); color: var(--color-surface); font: 600 11px/1 var(--font-sans); }
.sc-note__t { font-size: var(--text-small); color: var(--color-ink); }
.sc-note__d { font-size: var(--text-caption); color: var(--color-ink-dim); margin-top: 2px; line-height: 1.5; }`,
    html: `<div class="sc-note" role="status">
  <span class="sc-note__mark" aria-hidden="true">!</span>
  <div>
    <div class="sc-note__t">This design has no tokens yet</div>
    <div class="sc-note__d">Blocks will fall back to their own colours until the design system is set.</div>
  </div>
</div>`,
  },
];

/** The built-in library, newest first by category order. */
export const PRESET_COMPONENTS: DesignComponent[] = PRESETS.map((p) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  description: p.description,
  tags: p.tags ?? [],
  markup: block(p),
}));

const norm = (s: string) => s.toLowerCase().trim();

/** Presets plus whatever someone saved, presets first. */
export function componentLibrary(mine: DesignComponent[] = []): DesignComponent[] {
  const saved = mine
    .filter((c) => c && typeof c.markup === 'string' && c.markup.trim())
    .map((c) => ({ ...c, mine: true }));
  return [...PRESET_COMPONENTS, ...saved];
}

export interface ComponentFilter {
  query?: string;
  category?: ComponentCategory | 'all' | 'mine';
}

export function filterComponents(list: DesignComponent[], { query = '', category = 'all' }: ComponentFilter): DesignComponent[] {
  const terms = norm(query).split(/\s+/).filter(Boolean);
  return list.filter((c) => {
    if (category === 'mine') {
      if (!c.mine) return false;
    } else if (category !== 'all' && c.category !== category) return false;
    if (!terms.length) return true;
    const hay = norm([c.name, c.description, c.category, categoryLabel(c.category), ...(c.tags ?? [])].join(' '));
    return terms.every((t) => hay.includes(t));
  });
}

export function countByCategory(list: DesignComponent[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of list) out[c.category] = (out[c.category] ?? 0) + 1;
  return out;
}

/**
 * A component needs a name and markup, and must not carry a script: the preview
 * iframe runs with scripts allowed so the design page itself can animate, and
 * an inserted block has no business executing anything.
 */
export function validateComponent(input: { name?: string; markup?: string }): string | null {
  const name = (input.name ?? '').trim();
  const markup = (input.markup ?? '').trim();
  if (!name) return 'Give the component a name.';
  if (name.length > 80) return 'Keep the name under 80 characters.';
  if (!markup) return 'The component needs some markup.';
  if (markup.length > 80_000) return 'That is a lot of markup; keep it under 80k characters.';
  if (/<script[\s>]/i.test(markup)) return 'Scripts are not allowed in a component.';
  if (/on[a-z]+\s*=\s*["']?[^"'>]*javascript:/i.test(markup)) return 'Inline javascript: handlers are not allowed.';
  if (!/<[a-z][\s\S]*>/i.test(markup)) return 'That does not look like markup.';
  return null;
}

/** A stable id for a component someone saved, so the file name does not drift. */
export function componentId(name: string): string {
  const slug = norm(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'component';
  return `mine-${slug}`;
}

/**
 * The document a card renders. Tokens come from the open design so a block is
 * previewed on the same palette it will land in; the body is the component
 * itself, untouched.
 */
export function previewDoc(markup: string, tokensCss = '', extraCss = ''): string {
  return `<!doctype html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${tokensCss}</style>
<style>html,body{margin:0;padding:0;background:var(--color-surface,#fff);color:var(--color-ink,#111);font-family:var(--font-sans,system-ui,sans-serif)}${extraCss}</style>
</head><body>${markup}</body></html>`;
}
