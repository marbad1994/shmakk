/**
 * Atrium page layouts.
 *
 * A studio that builds gardens: the landing leads with a project plate rather
 * than a product shot, the portfolio is a wall of pieces with a single feature,
 * and the pricing page sells time rather than software seats. The soft radii and
 * long leading come from the tokens, so the same markup would still read as
 * Atrium if the palette moved.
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
  el,
  eyebrow,
  featureCard,
  footer,
  grid,
  headline,
  hero,
  icon,
  lead,
  meta,
  nav,
  panel,
  priceCard,
  quote,
  section,
  sectionHead,
  split,
  stack,
  subhead,
  table,
  workCard,
} from '../page-kit';
import { TEMPLATE_ID } from './theme';

const BRAND = 'Atrium';

const LINKS = ['Studio', 'Work', 'Journal', 'Contact'];

const FOOTER = [
  { title: 'Studio', links: ['About', 'Team', 'Process', 'Careers'] },
  { title: 'Work', links: ['Gardens', 'Courtyards', 'Public', 'Archive'] },
];

/** A rounded plate standing in for a project photograph. */
function plate(glyph: string, caption: string): string {
  return stack(
    3,
    el(
      'div',
      {
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        'aspect-ratio': '5 / 4',
        'border-radius': 'var(--ds-radius-xl)',
        background: 'var(--ds-surface-muted)',
        color: 'var(--ds-text-faint)',
      },
      icon(glyph, 44),
    ) + meta(caption),
    { gap: 2 },
  );
}

export const landing = definePage({
  templateId: TEMPLATE_ID,
  kind: 'landing',
  name: 'Atrium landing',
  summary:
    'Split hero with a project plate, three ways of working, a wall of recent projects and an invitation band.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Start a project' })),
    section(
      'hero',
      'Hero',
      band(
        hero({
          kicker: 'Landscape architecture',
          title: 'Gardens that hold up in the fourth year.',
          copy: 'We design courtyards, roof terraces and public gardens for people who will still be watering them a decade from now. Planting plans come with a maintenance calendar, not a mood board.',
          primary: 'Start a project',
          secondary: 'See the work',
          note: 'Four projects a year. Two slots open for spring.',
          aside: plate('globe', 'Hedgerow courtyard · completed 2025 · 240 m²'),
          layout: 'split',
        }),
        { pad: 'lg' },
      ),
    ),
    section(
      'approach',
      'Approach',
      band(
        stack(
          8,
          sectionHead({
            kicker: 'How we work',
            title: 'Three commitments, written into the contract.',
            copy: 'Each one exists because a garden failed without it, ours or somebody else’s.',
          }) +
            grid(260, 4, [
              featureCard({
                title: 'Plant for year four',
                copy: 'A planting plan is judged at maturity, not on opening day. We specify the fourth-year canopy in writing.',
                glyph: 'sparkles',
              }),
              featureCard({
                title: 'One maintenance calendar',
                copy: 'Pruning, division, watering and the month each task falls in. Written for the person holding the shears.',
                glyph: 'clock',
              }),
              featureCard({
                title: 'Soil before stone',
                copy: 'Drainage and structure are surveyed first. Hard landscaping follows the ground, never the other way around.',
                glyph: 'layers',
              }),
            ]),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'work',
      'Selected work',
      band(
        stack(
          8,
          sectionHead({
            kicker: 'Selected work',
            title: 'Recent gardens, still growing.',
            action: 'All projects',
          }) +
            grid(260, 4, [
              workCard({
                title: 'Hedgerow courtyard',
                discipline: 'Residential',
                blurb: 'A north facing yard turned into a fern gully with one raised seat and no lawn.',
                glyph: 'globe',
              }),
              workCard({
                title: 'School roof terrace',
                discipline: 'Public',
                blurb: 'Four hundred square metres that have to survive two hundred children a day.',
                glyph: 'users',
              }),
              workCard({
                title: 'Mill house garden',
                discipline: 'Residential',
                blurb: 'Restoring a 1904 orchard wall and planting against it rather than in front of it.',
                glyph: 'box',
              }),
            ]),
        ),
        { pad: 'lg', tone: 'muted' },
      ),
    ),
    section(
      'quote',
      'Testimonial',
      band(
        split(
          quote({
            text: 'The calendar is the thing. Everyone sends a planting plan; nobody tells you what to do in March of the third year.',
            name: 'Elise Norrland',
            role: 'Client, Hedgerow courtyard',
          }),
          stack(
            3,
            eyebrow('By the numbers') +
              table(
                ['Measure', 'Value'],
                [
                  ['Projects a year', '4'],
                  ['Survival at 4 years', '94%'],
                  ['Median build', '11 weeks'],
                  ['Maintenance visits', '2 / year'],
                ],
              ),
          ),
          { gap: 10, startBasis: 360, endBasis: 260, align: 'center' },
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'cta',
      'Call to action',
      band(
        ctaBand({
          title: 'Spring slots close in January.',
          copy: 'A first visit is an hour on site, an honest read of what the ground will support, and no fee.',
          primary: 'Book a site visit',
          secondary: 'Read the process',
          tone: 'surface',
        }),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section(
      'footer',
      'Footer',
      footer({
        brand: BRAND,
        note: 'Landscape architecture, planting plans and the calendar that keeps them alive.',
        columns: FOOTER,
      }),
    ),
  ],
});

export const portfolio = definePage({
  templateId: TEMPLATE_ID,
  kind: 'portfolio',
  name: 'Atrium work',
  summary:
    'A studio wall: four projects in a grid, one featured at full width with its brief, and an index of the archive.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Start a project' })),
    section(
      'header-block',
      'Archive header',
      band(
        stack(
          4,
          eyebrow('Work · 2019 to 2026') +
            display('Thirty one gardens, four a year.') +
            lead('Each project below is still maintained by the person who planted it. We list the year the planting was finished, not the year the drawings were approved.'),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'wall',
      'Project wall',
      band(
        grid(240, 4, [
          workCard({
            title: 'Hedgerow courtyard',
            discipline: 'Residential · 2025',
            blurb: 'Fern gully, one raised seat, no lawn. North facing and damp on purpose.',
            glyph: 'globe',
          }),
          workCard({
            title: 'School roof terrace',
            discipline: 'Public · 2024',
            blurb: 'Four hundred square metres built for two hundred children a day.',
            glyph: 'users',
          }),
          workCard({
            title: 'Mill house garden',
            discipline: 'Residential · 2023',
            blurb: 'A restored orchard wall, planted against rather than in front of.',
            glyph: 'box',
          }),
          workCard({
            title: 'Library reading court',
            discipline: 'Public · 2022',
            blurb: 'Six trees, one bench, and shade that arrives at three in the afternoon.',
            glyph: 'book',
          }),
        ]),
        { pad: 'lg' },
      ),
    ),
    section(
      'feature',
      'Featured project',
      band(
        split(
          stack(
            4,
            chip('Featured · 2025') +
              headline('Hedgerow courtyard') +
              body('The brief was a table for six in a yard that got two hours of sun. The answer was not a terrace: it was raising the bed along the north wall, planting ferns and hellebores into the damp, and letting the sun hours decide where the table went.', 'muted') +
              body('Four years on, the wall planting has closed over and the seat is in shade by four. That was the plan.', 'muted') +
              cluster(3, cta({ label: 'Read the case study', variant: 'quiet', size: 'sm' }) + meta('240 m² · residential · completed 2025')),
          ),
          plate('sparkles', 'Hedgerow courtyard, second spring after planting'),
          { gap: 10, startBasis: 360, endBasis: 300, align: 'center' },
        ),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section(
      'index',
      'Archive index',
      band(
        panel({
          title: 'Everything else',
          action: 'Download portfolio',
          inner: table(
            ['Project', 'Type', 'Year', 'Area'],
            [
              ['Library reading court', 'Public', '2022', '180 m²'],
              ['Terrace at Vintergatan', 'Residential', '2021', '65 m²'],
              ['Riverside walking garden', 'Public', '2020', '2.4 ha'],
              ['Cloister for St. Anne', 'Public', '2019', '340 m²'],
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
        note: 'Landscape architecture, planting plans and the calendar that keeps them alive.',
        columns: FOOTER,
      }),
    ),
  ],
});

export const pricing = definePage({
  templateId: TEMPLATE_ID,
  kind: 'pricing',
  name: 'Atrium services',
  summary:
    'Time and scope sold three ways, with the deliverables of each stage set out and a plain answer on what is not included.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Start a project' })),
    section(
      'header-block',
      'Services header',
      band(
        stack(
          4,
          eyebrow('Services') +
            display('We sell four projects a year.') +
            lead('Three ways to engage, all of them priced as a fixed fee for a defined scope. The site visit is free, because we would rather walk away early than design blind.'),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'tiers',
      'Service tiers',
      band(
        grid(250, 4, [
          priceCard({
            name: 'Consultation',
            price: '€850',
            cadence: 'one visit',
            blurb: 'An hour on site, then a written read.',
            features: ['Site visit and soil survey', 'Written feasibility note', 'Planting direction', 'Two weeks to decide'],
            action: 'Book a visit',
          }),
          priceCard({
            name: 'Full design',
            price: 'from €14k',
            cadence: 'per project',
            blurb: 'Drawings, planting plan, calendar.',
            features: [
              'Survey and drainage plan',
              'Planting plan to fourth year',
              'Contractor tender pack',
              'Maintenance calendar',
              'Two site visits during build',
            ],
            action: 'Start a project',
            featured: true,
            badge: 'Most chosen',
          }),
          priceCard({
            name: 'Maintenance',
            price: '€1.9k',
            cadence: 'per year',
            blurb: 'Two visits, and the plan updated.',
            features: ['Two seasonal visits', 'Calendar revised in place', 'Replacement planting advice', 'Direct line to the studio'],
            action: 'Add to a project',
          }),
        ]),
        { pad: 'lg' },
      ),
    ),
    section(
      'scope',
      'What is included',
      band(
        split(
          stack(
            3,
            eyebrow('Scope') +
              headline('What is not included, said plainly.') +
              body('We do not build. We tender the work to three contractors we have used before, and we check the quotes are comparable, but the contract is theirs.', 'muted') +
              body('Structural engineering, lighting supply and tree surgery are billed at cost by the people who do them. Nothing is marked up.', 'muted'),
          ),
          card(
            table(
              ['Stage', 'Included', 'Billed by'],
              [
                ['Site survey', 'yes', 'Studio'],
                ['Drainage design', 'yes', 'Studio'],
                ['Planting plan', 'yes', 'Studio'],
                ['Build', 'tendered', 'Contractor'],
                ['Structural work', 'no', 'Engineer'],
                ['Lighting supply', 'no', 'Supplier'],
                ['Tree surgery', 'no', 'Arborist'],
              ],
            ),
            { pad: 5 },
          ),
          { gap: 10, startBasis: 340, endBasis: 300, align: 'center' },
        ),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section(
      'quote',
      'Quote',
      band(
        quote({
          text: 'They talked us out of the terrace we asked for and into the garden we actually use.',
          name: 'Jonas Feldt',
          role: 'Mill house garden, 2023',
        }),
        { pad: 'lg' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'Four projects a year, by design.', columns: FOOTER })),
  ],
});

/** Every page this template ships, in gallery order. */
export const pages = [landing, portfolio, pricing];
