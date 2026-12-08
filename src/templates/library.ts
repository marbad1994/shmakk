/**
 * The page library: what a template actually puts on screen.
 *
 * The registry answers "what does this look like". This module answers "what is
 * on it", for all ten templates, so picking a look can hand the canvas a real
 * site instead of an empty folder.
 *
 * Four templates ship hand written pages (./atrium/pages.ts and friends). Those
 * are used as they are. The rest, plus the missing archetypes in the hand
 * written set (Phosphor has no pricing page, Ledger no landing page), are
 * composed here from the page kit with copy written for that template's subject.
 * A shared composition is honest here: the difference between these sites is
 * their words and their palette, not the fact that a hero is a hero.
 *
 * Everything renders from `--ds-*` variables only, so a page written here wears
 * whatever the design system says, and restyles when the template changes.
 */

import {
  band,
  ctaBand,
  definePage,
  featureCard,
  footer,
  grid,
  hero,
  nav,
  priceCard,
  quote,
  section,
  sectionHead,
  stack,
} from './page-kit';
import type { TemplatePage } from './page-types';
import type { TemplateId } from './_registry';
import { themeVariables } from './_registry';
// The base scale (space, type, weight, radius, shadows) that every page kit
// element is written against. Inlined into each rendered document below, so a
// page stands on its own instead of inheriting a sheet the folder may not have.
import baseTokens from '../design-system/tokens.css?raw';
import * as atrium from './atrium/pages';
import * as blueprint from './blueprint/pages';
import * as ledger from './ledger/pages';
import * as phosphor from './phosphor/pages';

/** Pages a template brings with it, hand written. */
const OWN: Partial<Record<TemplateId, TemplatePage[]>> = {
  atrium: atrium.pages,
  blueprint: blueprint.pages,
  ledger: ledger.pages,
  phosphor: phosphor.pages,
};

/** The copy one template speaks in. Shared composition, its own subject. */
interface Copy {
  brand: string;
  links: string[];
  action: string;
  kicker: string;
  title: string;
  blurb: string;
  note: string;
  features: { title: string; copy: string; glyph: string }[];
  quote: { text: string; name: string; role: string };
  plans: { name: string; price: string; cadence: string; blurb: string; features: string[]; action: string }[];
  closing: { title: string; copy: string; primary: string; secondary: string };
  /** Hero alignment. Campaign pages shout, product pages explain. */
  align: 'start' | 'center';
}

const COPY: Record<TemplateId, Copy> = {
  phosphor: {
    brand: 'Phosphor',
    links: ['Product', 'Pricing', 'Docs'],
    action: 'Start free',
    kicker: 'Pricing',
    title: 'Pay for the calls you make, nothing else.',
    blurb: 'Every plan includes the full API, the logs and the alerts. The only thing that changes is how much traffic you send through it.',
    note: 'Month to month. Cancel from the dashboard, no email required.',
    features: [
      { title: 'Full API', copy: 'The same endpoints on every plan, no feature gates hiding the useful half.', glyph: 'bolt' },
      { title: 'Logs kept 30 days', copy: 'Searchable request logs on all tiers, because debugging is not a premium feature.', glyph: 'layers' },
      { title: 'No seat pricing', copy: 'Add the whole team. We charge for traffic, not for people reading a dashboard.', glyph: 'users' },
    ],
    quote: { text: 'We moved three services onto it in a week. The bill went down and the on-call pager went quiet.', name: 'Dara Iversen', role: 'Platform lead, Kestrel' },
    plans: [
      { name: 'Hobby', price: '$0', cadence: 'forever', blurb: 'Side projects and prototypes.', features: ['100k requests a month', 'Shared edge', '30 day logs', 'Community support'], action: 'Start free' },
      { name: 'Team', price: '$49', cadence: 'per month', blurb: 'Production traffic for a small team.', features: ['5M requests a month', 'Dedicated edge', '90 day logs', 'Email support', 'Usage alerts'], action: 'Choose Team' },
      { name: 'Scale', price: 'Talk', cadence: 'to us', blurb: 'Forecastable traffic and a contract.', features: ['Unlimited requests', 'Multi region', 'Custom retention', 'Slack channel', '99.99% SLA'], action: 'Book a call' },
    ],
    closing: { title: 'Start on the free tier today.', copy: 'No card. The first hundred thousand requests are on us, and they stay free.', primary: 'Create an account', secondary: 'Read the docs' },
    align: 'start',
  },
  blueprint: {
    brand: 'Blueprint',
    links: ['Product', 'Pricing', 'Changelog'],
    action: 'Try it',
    kicker: 'Pricing',
    title: 'One price per workspace.',
    blurb: 'No per-seat maths, no storage surprise at the end of the quarter. Pick a workspace size and grow into it.',
    note: 'Annual invoicing available. Educational workspaces are free.',
    features: [
      { title: 'Versioned everything', copy: 'Diagrams, docs and the decisions behind them, with a diff you can read.', glyph: 'layers' },
      { title: 'Review by default', copy: 'Changes land as proposals, not as edits nobody saw coming.', glyph: 'check' },
      { title: 'Exports that survive', copy: 'SVG, PDF and a plain JSON dump. Your work is not a hostage.', glyph: 'box' },
    ],
    quote: { text: 'The proposals are the feature. Six months later we can still see why the schema looks like that.', name: 'Tomas Beier', role: 'Staff engineer, Northwind' },
    plans: [
      { name: 'Solo', price: '$0', cadence: 'forever', blurb: 'One workspace, one person.', features: ['3 projects', 'SVG export', 'Community support'], action: 'Start' },
      { name: 'Studio', price: '$24', cadence: 'per workspace', blurb: 'A team that reviews each other.', features: ['Unlimited projects', 'Proposal workflow', 'PDF export', 'Private links'], action: 'Choose Studio' },
      { name: 'Company', price: '$180', cadence: 'per workspace', blurb: 'Many teams, one standard.', features: ['SSO and SCIM', 'Audit log', 'Data residency', 'Named support'], action: 'Contact us' },
    ],
    closing: { title: 'Draw the system once.', copy: 'Then let the team review it instead of re-drawing it in four tools.', primary: 'Start a workspace', secondary: 'See a sample' },
    align: 'start',
  },
  ledger: {
    brand: 'Ledger',
    links: ['Journal', 'Pricing', 'Archive'],
    action: 'Subscribe',
    kicker: 'Independent since 2019',
    title: 'A slow read in a fast year.',
    blurb: 'Long form reporting on money, labour and the people who keep the books. No sponsored posts, no charts that flatter a client.',
    note: 'Published twice a month. The archive stays free.',
    features: [
      { title: 'Reported, not aggregated', copy: 'Every piece starts with a call, a visit or a document someone did not want us to have.', glyph: 'search' },
      { title: 'No ads, no tracking', copy: 'Readers pay, so the site does not have to sell what it knows about them.', glyph: 'check' },
      { title: 'The archive is free', copy: 'Six years of work is readable without an account. New issues are for subscribers.', glyph: 'layers' },
    ],
    quote: { text: 'The only place I have read an audit trail explained by someone who had actually walked the floor.', name: 'Ruth Adeyemi', role: 'Reader since 2021' },
    plans: [
      { name: 'Reader', price: '$0', cadence: 'forever', blurb: 'The archive and the weekly note.', features: ['Full archive', 'Weekly note', 'No tracking'], action: 'Create an account' },
      { name: 'Subscriber', price: '$8', cadence: 'per month', blurb: 'Every issue, as it lands.', features: ['Every issue', 'Comment threads', 'Quarterly print', 'The full archive, offline'], action: 'Subscribe' },
      { name: 'Patron', price: '$25', cadence: 'per month', blurb: 'For people who fund reporting.', features: ['Everything above', 'Annual editorial call', 'Named in the credits', 'Two print copies'], action: 'Become a patron' },
    ],
    closing: { title: 'Read one issue first.', copy: 'The latest piece is free, with no form in front of it.', primary: 'Read the latest', secondary: 'Browse the archive' },
    align: 'start',
  },
  atrium: {
    brand: 'Atrium',
    links: ['Studio', 'Work', 'Pricing'],
    action: 'Start a project',
    kicker: 'Working together',
    title: 'Time, priced plainly.',
    blurb: 'We sell weeks, not tickets. One fee covers the survey, the drawings, the planting plan and the first year of questions.',
    note: 'Two project slots open each quarter.',
    features: [
      { title: 'Fixed scope, fixed week count', copy: 'The proposal states how many weeks it takes. We do not come back for more.', glyph: 'clock' },
      { title: 'Survey included', copy: 'Drainage, soil and light are measured before anything is drawn.', glyph: 'layers' },
      { title: 'First year of care', copy: 'One call a month for a year, because a garden is not finished on handover day.', glyph: 'sparkles' },
    ],
    quote: { text: 'They quoted nine weeks and it took nine weeks. In this trade that is the whole review.', name: 'Per Holm', role: 'Client, Mill house garden' },
    plans: [
      { name: 'Consultation', price: '€900', cadence: 'one visit', blurb: 'Two hours on site and a written summary.', features: ['Site visit', 'Written summary', 'Planting pointers'], action: 'Book a visit' },
      { name: 'Garden plan', price: '€7,400', cadence: 'six weeks', blurb: 'The full drawing set and a planting plan.', features: ['Survey and levels', 'Drawing set', 'Planting plan', 'Maintenance calendar'], action: 'Start a plan' },
      { name: 'Full project', price: 'From €28,000', cadence: 'per project', blurb: 'Design, tendering and site supervision.', features: ['Everything above', 'Contractor tendering', 'Site supervision', 'First year of care'], action: 'Talk to us' },
    ],
    closing: { title: 'Tell us about the ground.', copy: 'Send a photograph and the address. We will say within a week if we are the right studio.', primary: 'Start a project', secondary: 'See the work' },
    align: 'start',
  },
  granite: {
    brand: 'Granite',
    links: ['Product', 'Pricing', 'Docs'],
    action: 'Sign in',
    kicker: 'Pricing',
    title: 'Straightforward pricing for teams that ship.',
    blurb: 'Every plan includes the full feature set. You are choosing how much history to keep and how fast support answers.',
    note: 'Prices in EUR, excluding VAT. Switch plans at any time.',
    features: [
      { title: 'Everything unlocked', copy: 'No greyed-out buttons. The feature list is the same on every plan.', glyph: 'check' },
      { title: 'Boring on purpose', copy: 'Predictable deploys, boring dashboards and no migrations that run at midnight.', glyph: 'layers' },
      { title: 'Migration in a day', copy: 'Import from a CSV or the API. We will sit with you while it runs.', glyph: 'bolt' },
    ],
    quote: { text: 'The migration finished before lunch and nobody on the team noticed the switch.', name: 'Ines Kovač', role: 'Head of ops, Feld' },
    plans: [
      { name: 'Starter', price: '€0', cadence: 'forever', blurb: 'One project, two people.', features: ['1 project', '7 day history', 'Community support'], action: 'Start' },
      { name: 'Team', price: '€39', cadence: 'per month', blurb: 'The default for a product team.', features: ['Unlimited projects', '90 day history', 'Email support', 'Audit log'], action: 'Choose Team' },
      { name: 'Business', price: '€149', cadence: 'per month', blurb: 'Compliance and long memory.', features: ['Everything in Team', 'Unlimited history', 'SSO', 'Priority support', 'DPA'], action: 'Talk to sales' },
    ],
    closing: { title: 'Try it against your own data.', copy: 'The trial is the product, not a tour of it. No card, no call.', primary: 'Start free', secondary: 'Book a walkthrough' },
    align: 'start',
  },
  nocturne: {
    brand: 'Nocturne',
    links: ['Tonight', 'Season', 'Membership'],
    action: 'Join',
    kicker: 'Membership',
    title: 'The season, in the dark.',
    blurb: 'Late concerts, readings and screenings in rooms that hold two hundred people. Members get the seats before they are announced.',
    note: 'Under 26s pay half, always, without asking.',
    features: [
      { title: 'First refusal on seats', copy: 'A week before public sale, members get the link. No queue, no lottery.', glyph: 'sparkles' },
      { title: 'The room matters', copy: 'We book spaces for how they sound, not for how many people they fit.', glyph: 'layers' },
      { title: 'Bring someone', copy: 'Every membership includes a plus one, because nobody goes to these alone.', glyph: 'users' },
    ],
    quote: { text: 'I have seen four things this year I would never have found on my own, and the bar afterwards is half of it.', name: 'Alma Restad', role: 'Member since 2023' },
    plans: [
      { name: 'Listener', price: '€0', cadence: 'to try', blurb: 'The newsletter and the public dates.', features: ['Newsletter', 'Public dates', 'Standby list'], action: 'Sign up' },
      { name: 'Member', price: '€14', cadence: 'per month', blurb: 'Early seats and a plus one.', features: ['Early booking', 'Two tickets per show', 'Member bar', 'Programme notes'], action: 'Join' },
      { name: 'Patron', price: '€60', cadence: 'per month', blurb: 'For people who fund the season.', features: ['Everything above', 'Rehearsal invitations', 'Named in the programme', 'Two extra seats'], action: 'Become a patron' },
    ],
    closing: { title: 'Come to one night first.', copy: 'Standby seats open an hour before the doors and cost what you want to pay.', primary: 'See this month', secondary: 'How standby works' },
    align: 'center',
  },
  signal: {
    brand: 'Signal',
    links: ['Programme', 'Pricing', 'Venues'],
    action: 'Book a seat',
    kicker: 'Two days, one room',
    title: 'Talks that fit in a notebook.',
    blurb: 'Eighteen speakers, thirty minutes each, no panels. Everything is recorded and published the same week, free.',
    note: 'The room holds 240. Recordings go up within four days.',
    features: [
      { title: 'No panel discussions', copy: 'One person, one argument, thirty minutes. If it needs a moderator it does not belong here.', glyph: 'bolt' },
      { title: 'Recordings are free', copy: 'Every talk is online the same week, with the slides and a transcript.', glyph: 'layers' },
      { title: 'Lunch is included', copy: 'And so is the coffee, because a day of talks lives or dies on the second coffee.', glyph: 'check' },
    ],
    quote: { text: 'Three of the eighteen talks changed something we actually shipped that quarter.', name: 'Oskar Lind', role: 'Attendee, 2025' },
    plans: [
      { name: 'Online', price: '€0', cadence: 'forever', blurb: 'Every recording, as it lands.', features: ['All recordings', 'Slides and transcripts', 'Weekly notes'], action: 'Watch free' },
      { name: 'In the room', price: '€180', cadence: 'both days', blurb: 'Both days, lunch and the bar.', features: ['Both days', 'Lunch and coffee', 'The evening bar', 'Recordings included'], action: 'Book a seat' },
      { name: 'Team of five', price: '€750', cadence: 'both days', blurb: 'Bring the people who ship.', features: ['Five seats', 'Reserved rows', 'Team lunch table', 'Recordings included'], action: 'Book five' },
    ],
    closing: { title: 'The next one is in May.', copy: 'Seats go on sale in March. The newsletter gets the link a day early.', primary: 'Join the list', secondary: 'Watch last year' },
    align: 'center',
  },
  coastal: {
    brand: 'Coastal',
    links: ['Rooms', 'Pricing', 'The coast'],
    action: 'Check dates',
    kicker: 'Rates',
    title: 'Nine rooms, one beach, no resort fee.',
    blurb: 'Breakfast is included, the bikes are included, the parking is included. The price you see is the price on the bill.',
    note: 'Two night minimum in July and August. Dogs stay free.',
    features: [
      { title: 'Everything included', copy: 'Breakfast, bikes, towels, parking, and the coffee machine in the room.', glyph: 'check' },
      { title: 'Nine rooms only', copy: 'Small enough that the person at the desk knows which path is dry today.', glyph: 'layers' },
      { title: 'Out of season is better', copy: 'October on this coast is quiet, cheap and usually still warm enough to swim.', glyph: 'sparkles' },
    ],
    quote: { text: 'We came for two nights in October and stayed five. Nobody upsold us anything.', name: 'Maja & Per', role: 'Guests, room 4' },
    plans: [
      { name: 'Garden room', price: '€145', cadence: 'per night', blurb: 'Ground floor, doors onto the courtyard.', features: ['King bed', 'Breakfast', 'Bikes', 'Parking'], action: 'Check dates' },
      { name: 'Sea room', price: '€210', cadence: 'per night', blurb: 'First floor, balcony, the whole horizon.', features: ['King bed', 'Balcony', 'Breakfast', 'Bikes', 'Parking', 'Late checkout'], action: 'Check dates' },
      { name: 'The boathouse', price: '€340', cadence: 'per night', blurb: 'Its own building, forty metres from the water.', features: ['Two bedrooms', 'Kitchen', 'Sauna', 'Breakfast delivered', 'Parking for two'], action: 'Enquire' },
    ],
    closing: { title: 'The coast is quiet in October.', copy: 'Rates drop a third after the first week and the water is still fine.', primary: 'Check availability', secondary: 'See the rooms' },
    align: 'start',
  },
  clay: {
    brand: 'Clay',
    links: ['Shop', 'Pricing', 'Studio'],
    action: 'Visit the studio',
    kicker: 'Membership',
    title: 'A new piece every month, made by hand.',
    blurb: 'A small ceramics studio. Members get the month’s piece before it goes to the shop, and a note on what went wrong in the kiln.',
    note: 'Fired in small batches. Expect variation, that is the point.',
    features: [
      { title: 'Made in the studio', copy: 'One potter, one wheel, one kiln. Nothing here is ordered from a catalogue.', glyph: 'sparkles' },
      { title: 'The kiln notes', copy: 'What cracked, what glaze ran and why the second batch is better. Included with every piece.', glyph: 'layers' },
      { title: 'Repairs for life', copy: 'Break a handle and send it back. We will make it whole for the cost of postage.', glyph: 'check' },
    ],
    quote: { text: 'The mug that arrived had the glazing notes in the box, in pencil. Nobody does that.', name: 'Hanne Vik', role: 'Member, third year' },
    plans: [
      { name: 'Shop', price: '€0', cadence: 'per visit', blurb: 'Buy what is on the shelf.', features: ['Shelf pieces', 'Repair service', 'Studio visits'], action: 'Browse the shop' },
      { name: 'Member', price: '€28', cadence: 'per month', blurb: 'The monthly piece, first refusal.', features: ['Monthly piece', 'First refusal', 'Kiln notes', '10% off the shop'], action: 'Join' },
      { name: 'Studio', price: '€95', cadence: 'per month', blurb: 'Throw your own, twice a month.', features: ['Two sessions a month', 'Clay and glaze', 'Firing included', 'The monthly piece'], action: 'Book a wheel' },
    ],
    closing: { title: 'Come and hold one.', copy: 'The studio is open Thursday to Sunday. There is always a second cup.', primary: 'Visit the studio', secondary: 'Browse the shop' },
    align: 'start',
  },
  orchid: {
    brand: 'Orchid',
    links: ['Collection', 'Pricing', 'Atelier'],
    action: 'Book a fitting',
    kicker: 'The atelier',
    title: 'Made to your measurements, in three weeks.',
    blurb: 'A small atelier working in silk and wool. Choose the cloth, we take the measurements, the piece is cut for you and nobody else.',
    note: 'Three fittings included. Cloth is chosen from the current season.',
    features: [
      { title: 'Cut for one body', copy: 'No size run, no grading. The pattern is yours and stays on file for reorders.', glyph: 'sparkles' },
      { title: 'Three weeks, not three months', copy: 'One atelier, six machinists, no offshore step to wait for.', glyph: 'clock' },
      { title: 'Cloth you can trace', copy: 'Every bolt comes with the mill, the weight and the season it was woven.', glyph: 'layers' },
    ],
    quote: { text: 'The second jacket, ordered a year later from the file, fitted like the first.', name: 'Sofia Ekdahl', role: 'Client' },
    plans: [
      { name: 'Consultation', price: '€120', cadence: 'one hour', blurb: 'Cloth, cut and cost, in the atelier.', features: ['Cloth selection', 'Measurements', 'Written quote'], action: 'Book a fitting' },
      { name: 'Jacket', price: 'From €1,850', cadence: 'three weeks', blurb: 'Two fittings and a pattern on file.', features: ['Two fittings', 'Pattern on file', 'Alterations for a year'], action: 'Start a jacket' },
      { name: 'Wardrobe', price: 'From €6,400', cadence: 'per season', blurb: 'Four pieces built around one cloth story.', features: ['Four pieces', 'Three fittings', 'Priority atelier time', 'Seasonal refresh'], action: 'Enquire' },
    ],
    closing: { title: 'Book an hour in the atelier.', copy: 'Bring a jacket that fits. It tells us more than a measurement sheet.', primary: 'Book a fitting', secondary: 'See the collection' },
    align: 'center',
  },
};

function standardLanding(id: TemplateId): TemplatePage {
  const c = COPY[id];
  return definePage({
    templateId: id,
    kind: 'landing',
    name: `${c.brand} landing`,
    summary: `Hero, three commitments, a client quote and a closing band, written for ${c.brand}.`,
    sections: [
      section('header', 'Header', nav({ brand: c.brand, links: c.links, action: c.action })),
      section(
        'hero',
        'Hero',
        band(
          hero({
            kicker: c.note,
            title: c.title,
            copy: c.blurb,
            primary: c.action,
            secondary: 'How it works',
            layout: c.align === 'center' ? 'centered' : 'split',
            align: c.align,
          }),
          { pad: 'lg' },
        ),
      ),
      section(
        'features',
        'What you get',
        band(
          stack(
            8,
            sectionHead({ kicker: 'What you get', title: 'Three things, done properly.', align: c.align }) +
              grid(260, 4, c.features.map((f) => featureCard(f))),
          ),
          { pad: 'lg', tone: 'muted' },
        ),
      ),
      section('quote', 'Client', band(quote(c.quote), { pad: 'lg' })),
      section(
        'closing',
        'Closing',
        band(ctaBand({ title: c.closing.title, copy: c.closing.copy, primary: c.closing.primary, secondary: c.closing.secondary, tone: 'inverse' })),
      ),
      section(
        'footer',
        'Footer',
        band(
          footer({
            brand: c.brand,
            note: 'Built from the design system. Every colour and corner reads a token.',
            columns: [{ title: 'Site', links: c.links }, { title: 'More', links: ['About', 'Contact'] }],
            tone: 'muted',
          }),
          { pad: 'md', rule: 'top' },
        ),
      ),
    ],
  });
}

function standardPricing(id: TemplateId): TemplatePage {
  const c = COPY[id];
  return definePage({
    templateId: id,
    kind: 'pricing',
    name: `${c.brand} pricing`,
    summary: 'Three plans with the same feature list on each, plus a closing band.',
    sections: [
      section('header', 'Header', nav({ brand: c.brand, links: c.links, action: c.action })),
      section(
        'intro',
        'Intro',
        band(
          stack(
            6,
            sectionHead({ kicker: c.kicker, title: c.title, copy: c.blurb, align: 'center' }) +
              grid(240, 5, c.plans.map((plan, i) => priceCard({ ...plan, featured: i === 1 }))),
          ),
          { pad: 'lg' },
        ),
      ),
      section('note', 'Small print', band(quote(c.quote), { pad: 'md', tone: 'muted', rule: 'top' })),
      section(
        'closing',
        'Closing',
        band(ctaBand({ title: c.closing.title, copy: c.closing.copy, primary: c.closing.primary, secondary: c.closing.secondary, tone: 'inverse' })),
      ),
      section(
        'footer',
        'Footer',
        band(
          footer({
            brand: c.brand,
            note: c.note,
            columns: [{ title: 'Site', links: c.links }],
            tone: 'muted',
          }),
          { pad: 'md', rule: 'top' },
        ),
      ),
    ],
  });
}

/** File name a page is written to. The landing page is always the folder's index. */
export function fileNameFor(page: TemplatePage): string {
  return page.kind === 'landing' ? 'index.html' : `${page.kind}.html`;
}

/**
 * Every page a template offers, hand written ones first, with landing and
 * pricing guaranteed so "pick a look" always produces a site rather than a
 * fragment.
 */
export function pagesFor(id: TemplateId): TemplatePage[] {
  const own = OWN[id] ?? [];
  const kinds = new Set(own.map((p) => p.kind));
  const pages = [...own];
  if (!kinds.has('landing')) pages.unshift(standardLanding(id));
  if (!kinds.has('pricing')) pages.push(standardPricing(id));
  return pages;
}

/**
 * A page as a standalone document: the design system's own sheet first (the
 * space, type, weight, radius and shadow scales, plus the `--component-*`
 * aliases), then the template's `--ds-*` variables for both modes, so the page
 * reads correctly even when it is opened on its own and follows the viewer's
 * colour scheme. The template wins over the base sheet: same specificity, later
 * in the cascade.
 */
export function renderDocument(page: TemplatePage, id: TemplateId): string {
  const light = themeVariables(id, 'light');
  const dark = themeVariables(id, 'dark');
  const decls = (vars: Record<string, string>) =>
    Object.entries(vars)
      .map(([name, value]) => `${name}:${value}`)
      .join(';');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(page.name)}</title>
<link rel="stylesheet" href="tokens.css">
<style>
${baseTokens}
:root{${decls(light)}}
@media (prefers-color-scheme: dark){:root{${decls(dark)}}}
html,body{margin:0;padding:0;background:var(--ds-surface);color:var(--ds-text);}
*{box-sizing:border-box;}
</style>
</head>
<body>
${page.markup}
</body>
</html>
`;
}

/** The page files a template writes into a design folder. */
export function pageFiles(id: TemplateId): { path: string; content: string }[] {
  return pagesFor(id).map((page) => ({ path: fileNameFor(page), content: renderDocument(page, id) }));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] as string);
}
