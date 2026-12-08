/**
 * Ledger page layouts.
 *
 * Reading first, commerce second. The blog opens on a masthead with a rule and a
 * dateline instead of a hero, because an editorial page should look like a page.
 * Prices and the archive reuse the same rule-led rhythm: no shadows anywhere, one
 * accent used only for the kicker and the one link that matters.
 */

import {
  band,
  body,
  card,
  chip,
  cluster,
  cta,
  ctaBand,
  definePage,
  display,
  eyebrow,
  footer,
  grid,
  headline,
  lead,
  meta,
  nav,
  panel,
  postCard,
  priceCard,
  quote,
  section,
  split,
  stack,
  subhead,
  table,
  workCard,
} from '../page-kit';
import { TEMPLATE_ID } from './theme';

const BRAND = 'The Quiet Ledger';

const LINKS = ['Latest', 'Markets', 'Analysis', 'Archive'];

const FOOTER = [
  { title: 'Sections', links: ['Latest', 'Markets', 'Analysis', 'Letters'] },
  { title: 'The paper', links: ['About', 'Masthead', 'Ethics', 'Contact'] },
];

export const blog = definePage({
  templateId: TEMPLATE_ID,
  kind: 'blog',
  name: 'Ledger front page',
  summary:
    'A newspaper front page: rule, dateline, one lead story beside a column of two, then a dated index.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Subscribe' })),
    section(
      'masthead',
      'Masthead',
      band(
        stack(
          4,
          cluster(
            2,
            eyebrow('Issue 214 · 17 November') +
              meta('The money letter, published on Mondays') +
              chip('No advertising', 'neutral'),
            { 'justify-content': 'space-between' },
          ) +
            display('The rate cut nobody priced in.') +
            lead('Three central banks, one quiet Thursday, and a bond market that had already decided.'),
        ),
        { pad: 'md', rule: 'bottom' },
      ),
    ),
    section(
      'lead',
      'Lead story',
      band(
        split(
          stack(
            4,
            eyebrow('Analysis') +
              headline('Why the long end moved first') +
              body('The short end follows announcements. The long end follows arithmetic, and the arithmetic changed in September when two of the three banks revised their neutral estimates without saying so.', 'muted') +
              body('This piece follows the revisions through eleven weeks of auction data, and finds the moment the curve stopped believing the guidance.', 'muted') +
              cluster(3, meta('By Ingrid Halvorsen · 18 min read') + cta({ label: 'Read the piece', variant: 'quiet', size: 'sm' })),
          ),
          stack(
            3,
            postCard({
              kicker: 'Markets',
              title: 'A quiet week for credit, and why that is the story',
              excerpt: 'Spreads held flat through a repricing that should have moved them. Somebody was buying.',
              byline: 'Tomas Ek · 9 min read',
            }) +
              postCard({
                kicker: 'Letter',
                title: 'On the uselessness of forecasts',
                excerpt: 'A reader takes issue with last week’s number, and is mostly right.',
                byline: 'Letters · 4 min read',
              }),
          ),
          { gap: 10, startBasis: 380, endBasis: 280, align: 'start' },
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'columns',
      'Three columns',
      band(
        grid(240, 6, [
          postCard({
            kicker: 'Markets',
            title: 'The basis trade comes back',
            excerpt: 'Same trade, smaller size, better collateral. The lesson was learned in the middle, not at the edges.',
            byline: 'Ingrid Halvorsen · 11 min',
          }),
          postCard({
            kicker: 'Industry',
            title: 'Two insurers, one reserving model',
            excerpt: 'A merger that looks like consolidation and is really a bet on interest rate duration.',
            byline: 'Tomas Ek · 7 min',
          }),
          postCard({
            kicker: 'History',
            title: '1974, again, probably not',
            excerpt: 'Every drawn comparison to the seventies skips the part where the labour market was different.',
            byline: 'Marta Ruiz · 14 min',
          }),
        ]),
        { pad: 'lg', tone: 'muted', rule: 'both' },
      ),
    ),
    section(
      'index',
      'Index',
      band(
        panel({
          title: 'This week’s index',
          action: 'Full archive',
          inner: table(
            ['Piece', 'Section', 'Author', 'Read'],
            [
              ['Why the long end moved first', 'Analysis', 'I. Halvorsen', '18 min'],
              ['A quiet week for credit', 'Markets', 'T. Ek', '9 min'],
              ['On the uselessness of forecasts', 'Letters', 'Readers', '4 min'],
              ['Two insurers, one reserving model', 'Industry', 'T. Ek', '7 min'],
              ['1974, again, probably not', 'History', 'M. Ruiz', '14 min'],
            ],
          ),
        }),
        { pad: 'md' },
      ),
    ),
    section(
      'footer',
      'Footer',
      footer({
        brand: BRAND,
        note: 'A weekly money letter. Reader funded, no advertising.',
        columns: FOOTER,
      }),
    ),
  ],
});

export const pricing = definePage({
  templateId: TEMPLATE_ID,
  kind: 'pricing',
  name: 'Ledger subscription',
  summary:
    'Three subscription tiers set as printed offers, with what the money pays for spelled out underneath.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Subscribe' })),
    section(
      'header-block',
      'Offer header',
      band(
        stack(
          4,
          eyebrow('Subscription') +
            display('Pay for the writing, nothing else.') +
            lead('No advertising, no sponsored research, no data licensing. Three ways to read, one of which is free and always will be.'),
        ),
        { pad: 'lg', rule: 'bottom' },
      ),
    ),
    section(
      'tiers',
      'Tiers',
      band(
        grid(240, 6, [
          priceCard({
            name: 'Weekly letter',
            price: '$0',
            cadence: 'forever',
            blurb: 'One piece, every Monday.',
            features: ['Monday letter', 'Full archive after a year', 'Reader comments'],
            action: 'Sign up',
          }),
          priceCard({
            name: 'Subscriber',
            price: '$9',
            cadence: '/ month',
            blurb: 'Everything, as it is published.',
            features: [
              'Every piece on publication',
              'Complete archive since 2011',
              'Quarterly data supplement',
              'Letters, and replies',
            ],
            action: 'Subscribe',
            featured: true,
            badge: 'Reader funded',
          }),
          priceCard({
            name: 'Institution',
            price: '$420',
            cadence: '/ year',
            blurb: 'For a desk of up to twenty.',
            features: ['Twenty seats', 'Print edition', 'Licensed reprints', 'Invoice billing'],
            action: 'Request invoice',
          }),
        ]),
        { pad: 'lg' },
      ),
    ),
    section(
      'accounts',
      'Where the money goes',
      band(
        split(
          stack(
            3,
            eyebrow('Accounts') +
              headline('Published in full, once a year.') +
              body('A small paper should show its arithmetic. This is the 2025 statement, unedited: writer fees, hosting, and the one line item nobody expects.', 'muted') +
              cluster(2, cta({ label: 'Read the statement', variant: 'quiet', size: 'sm' })),
          ),
          card(
            table(
              ['Line', 'Share'],
              [
                ['Writer fees', '61%'],
                ['Editing and fact check', '14%'],
                ['Hosting and archive', '9%'],
                ['Legal and accounting', '6%'],
                ['Reserve', '10%'],
              ],
            ),
            { pad: 5 },
          ),
          { gap: 10, startBasis: 320, endBasis: 280, align: 'center' },
        ),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section(
      'quote',
      'Quote',
      band(
        quote({
          text: 'I cancelled four subscriptions and kept one. It is the only one that ever told me what the number meant.',
          name: 'Hanna Weiss',
          role: 'Subscriber since 2017',
        }),
        { pad: 'lg' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'A weekly money letter. Reader funded, no advertising.', columns: FOOTER })),
  ],
});

export const portfolio = definePage({
  templateId: TEMPLATE_ID,
  kind: 'portfolio',
  name: 'Ledger archive',
  summary:
    'A cover archive: four report covers in a grid, the series note beside the current edition, and a full index below.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: ['Latest', 'Archive', 'Series', 'About'], action: 'Subscribe' })),
    section(
      'header-block',
      'Archive header',
      band(
        stack(
          4,
          eyebrow('The archive') +
            display('Forty one covers, fifteen years.') +
            lead('Each quarterly edition was written as a single argument, printed once, and never revised. The covers below are collected here for the first time.'),
        ),
        { pad: 'lg', rule: 'bottom' },
      ),
    ),
    section(
      'covers',
      'Covers',
      band(
        grid(240, 6, [
          workCard({
            title: 'The Long End',
            discipline: '2026 · Q3',
            blurb: 'The edition that called the curve repricing four weeks early.',
            glyph: 'chart',
          }),
          workCard({
            title: 'Quiet Credit',
            discipline: '2026 · Q1',
            blurb: 'On spreads that refused to move while everything else did.',
            glyph: 'layers',
          }),
          workCard({
            title: 'The Reserve',
            discipline: '2025 · Q4',
            blurb: 'What a central bank actually holds, drawn to scale.',
            glyph: 'box',
          }),
          workCard({
            title: 'After the Cap',
            discipline: '2025 · Q2',
            blurb: 'Price controls, eleven months later, measured against the forecast.',
            glyph: 'globe',
          }),
        ]),
        { pad: 'lg' },
      ),
    ),
    section(
      'series',
      'Series note',
      band(
        split(
          stack(
            3,
            eyebrow('Series') +
              headline('Each cover is one argument.') +
              body('An edition is commissioned as a single question, written by one person, and edited by another. Two of the forty one were reprinted; both are marked in the index.', 'muted'),
          ),
          card(
            stack(
              3,
              subhead('Now reading') +
                meta('2026 · Q3 · 64 pages') +
                body('The Long End follows eleven weeks of auction data to the Thursday the guidance stopped working.', 'muted') +
                cluster(2, cta({ label: 'Open the edition', variant: 'primary', size: 'sm' })),
            ),
            { pad: 6 },
          ),
          { gap: 10, startBasis: 340, endBasis: 280, align: 'center' },
        ),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section(
      'index',
      'Full index',
      band(
        panel({
          title: 'All forty one editions',
          action: 'Download index',
          inner: table(
            ['Edition', 'Question', 'Author', 'Pages'],
            [
              ['2026 Q3', 'Why the long end moved first', 'I. Halvorsen', '64'],
              ['2026 Q1', 'Why credit stayed quiet', 'T. Ek', '52'],
              ['2025 Q4', 'What a reserve really holds', 'M. Ruiz', '71'],
              ['2025 Q2', 'After the cap', 'I. Halvorsen', '48'],
            ],
          ),
        }),
        { pad: 'md' },
      ),
    ),
    section(
      'cta',
      'Call to action',
      band(
        ctaBand({
          title: 'The archive is the argument.',
          copy: 'A subscription opens all forty one editions, plus the quarterly data supplement that goes with each one.',
          primary: 'Subscribe',
          secondary: 'Read the free letter first',
          tone: 'surface',
        }),
        { pad: 'lg', rule: 'top' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'A weekly money letter. Reader funded, no advertising.', columns: FOOTER })),
  ],
});

/** Every page this template ships, in gallery order. */
export const pages = [blog, pricing, portfolio];
