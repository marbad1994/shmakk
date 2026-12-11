/**
 * Phosphor page layouts.
 *
 * Three pages, chosen to show the three things this design has to survive:
 * a marketing landing, a dense operational dashboard and a reading-first blog.
 * All three are plain markup on `var(--ds-…)`, so they also run under any other
 * template without a change.
 */

import {
  band,
  body,
  card,
  chip,
  cluster,
  codeBlock,
  cta,
  ctaBand,
  definePage,
  el,
  featureCard,
  footer,
  grid,
  hero,
  lead,
  logoRow,
  meta,
  meter,
  nav,
  panel,
  postCard,
  quote,
  section,
  sectionHead,
  split,
  stack,
  statTile,
  subhead,
  table,
} from '../page-kit';
import { TEMPLATE_ID } from './theme';

const BRAND = 'Kestrel';

const LINKS = ['Product', 'Docs', 'Pricing', 'Changelog'];

const FOOTER_COLUMNS = [
  { title: 'Product', links: ['Overview', 'Incidents', 'Status pages', 'Integrations'] },
  { title: 'Company', links: ['About', 'Careers', 'Security', 'Contact'] },
];

/** The hero's right hand side: a small incident panel, not a stock illustration. */
function heroPanel(): string {
  return card(
    cluster(2, chip('Degraded') + chip('api-gateway', 'neutral')) +
      stack(
        1,
        subhead('Checkout latency', 'lg') +
          meta('Opened 4 minutes ago · 3 services · 1 responder'),
      ) +
      meter('Error budget left', 38) +
      codeBlock([
        '14:02  api-gateway   p99 1840ms  ▲',
        '14:03  checkout      retries 312 ▲',
        '14:04  kestrel       grouped 3 alerts',
      ]),
    { pad: 5, radius: 'lg', shadow: 'md' },
  );
}

export const landing = definePage({
  templateId: TEMPLATE_ID,
  kind: 'landing',
  name: 'Kestrel landing',
  summary:
    'Split hero with a live incident panel, a proof row, three features in a grid and a closing call to action.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Start free' })),
    section(
      'hero',
      'Hero',
      band(
        hero({
          kicker: 'Incident response',
          title: 'The page you open when production is on fire.',
          copy: 'Kestrel watches your services, groups the alerts that belong together and puts them on one timeline. No dashboard archaeology at 3am.',
          primary: 'Start free',
          secondary: 'Read the docs',
          note: 'Free for teams under five. No card, no sales call.',
          aside: heroPanel(),
        }),
        { pad: 'lg' },
      ),
    ),
    section(
      'proof',
      'Proof row',
      band(
        stack(
          4,
          meta('Grouping alerts for teams at') + logoRow(['Northwind', 'Parallax', 'Dunmore', 'Okapi', 'Sable']),
        ),
        { pad: 'sm', tone: 'muted', rule: 'both' },
      ),
    ),
    section(
      'features',
      'Features',
      band(
        stack(
          8,
          sectionHead({
            kicker: 'What it does',
            title: 'Three jobs, all of them at 3am.',
            copy: 'Everything here exists because someone had to open six tabs to answer one question.',
          }) +
            grid(260, 4, [
              featureCard({
                title: 'Group, do not page',
                copy: 'Three alerts from one broken dependency arrive as one incident with three services attached.',
                glyph: 'layers',
              }),
              featureCard({
                title: 'One timeline',
                copy: 'Deploys, flags and alerts share a clock, so cause and effect sit on the same line.',
                glyph: 'clock',
              }),
              featureCard({
                title: 'Own up, out loud',
                copy: 'A responder is named in the first minute and the channel knows who it is.',
                glyph: 'users',
              }),
            ]),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'quote',
      'Testimonial',
      band(
        split(
          quote({
            text: 'We cut page volume by two thirds in the first week. Nothing got quieter, the noise just stopped arriving in pieces.',
            name: 'Petra Lindqvist',
            role: 'Head of Platform, Northwind',
          }),
          grid(140, 4, [
            statTile({ label: 'Page volume', value: '-64%', note: 'First 30 days' }),
            statTile({ label: 'Time to own', value: '48s', note: 'Median' }),
            statTile({ label: 'Services', value: '212', note: 'One workspace' }),
            statTile({ label: 'Cost', value: '$0', note: 'Under five seats' }),
          ]),
          { gap: 10, align: 'center' },
        ),
        { pad: 'lg', tone: 'muted' },
      ),
    ),
    section(
      'cta',
      'Call to action',
      band(
        ctaBand({
          title: 'Point it at staging first.',
          copy: 'Install the agent, watch one week of real traffic, then decide. Nothing to rip out if you walk away.',
          primary: 'Create a workspace',
          secondary: 'Talk to an engineer',
        }),
        { pad: 'lg', tone: 'inverse' },
      ),
    ),
    section(
      'footer',
      'Footer',
      footer({
        brand: BRAND,
        note: 'Incident response for teams that would rather ship than triage.',
        columns: FOOTER_COLUMNS,
      }),
    ),
  ],
});

export const dashboard = definePage({
  templateId: TEMPLATE_ID,
  kind: 'dashboard',
  name: 'Kestrel dashboard',
  summary:
    'An operational overview: four counters, an incident table, service health meters and a deploy queue.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: ['Overview', 'Incidents', 'Services', 'On call'], action: 'New incident' })),
    section(
      'summary',
      'Summary',
      band(
        cluster(
          3,
          chip('All systems degraded') +
            meta('Updated 12 seconds ago · eu-north-1, us-east-1') +
            cta({ label: 'Open war room', variant: 'secondary', size: 'sm' }),
          { 'justify-content': 'space-between' },
        ),
        { pad: 'sm', width: 'wide' },
      ),
    ),
    section(
      'counters',
      'Counters',
      band(
        grid(180, 4, [
          statTile({ label: 'Open incidents', value: '3', note: '1 critical, 2 minor' }),
          statTile({ label: 'Ack time', value: '42s', note: 'Median, last 24h' }),
          statTile({ label: 'Error budget', value: '38%', note: 'checkout, 14 day window' }),
          statTile({ label: 'Deploys', value: '19', note: 'Since midnight' }),
        ]),
        { pad: 'sm', tone: 'surface' },
      ),
    ),
    section(
      'incidents',
      'Incident table',
      band(
        grid(
          420,
          4,
          [
            panel({
              title: 'Active incidents',
              action: 'Export',
              inner: table(
                ['Incident', 'Service', 'Sev', 'Owner', 'Duration'],
                [
                  ['Checkout latency', 'api-gateway', 'SEV-1', 'p.lindqvist', '4m 12s'],
                  ['Retry storm', 'checkout', 'SEV-2', 'unassigned', '11m 40s'],
                  ['Queue backlog', 'billing', 'SEV-3', 'a.okafor', '38m 05s'],
                ],
              ),
            }),
            panel({
              title: 'Service health',
              action: 'All services',
              inner: stack(
                4,
                meter('api-gateway', 62) +
                  meter('checkout', 38) +
                  meter('billing', 81) +
                  meter('search', 96) +
                  meter('notifications', 74),
              ),
            }),
          ],
          { 'align-items': 'start' },
        ),
        { pad: 'sm' },
      ),
    ),
    section(
      'queue',
      'Deploy queue',
      band(
        card(
          cluster(2, chip('Queue', 'neutral')) +
            stack(
              3,
              subhead('Four changes waiting on a green board', 'lg') +
                lead('The queue holds until every incident above is acknowledged, so a rollback never lands mid incident.'),
            ) +
            table(
              ['Change', 'Author', 'Target', 'State'],
              [
                ['#1842  gateway timeout 30s → 45s', 'a.okafor', 'api-gateway', 'blocked'],
                ['#1843  retry budget 3 → 2', 'p.lindqvist', 'checkout', 'ready'],
                ['#1844  drop legacy webhook route', 'r.dunmore', 'billing', 'ready'],
              ],
            ),
          { pad: 6 },
        ),
        { pad: 'sm', tone: 'muted' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'Kestrel workspace · eu-north-1', columns: [] })),
  ],
});

export const blog = definePage({
  templateId: TEMPLATE_ID,
  kind: 'blog',
  name: 'Kestrel blog',
  summary: 'A reading first index: stacked masthead, three featured posts and a dated archive table.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: ['Product', 'Blog', 'Docs', 'Careers'], action: 'Start free' })),
    section(
      'masthead',
      'Masthead',
      band(
        stack(
          4,
          hero({
            kicker: 'Notes from the on call rotation',
            title: 'What we learned the night billing fell over.',
            copy: 'Write ups from the team that carries the pager. Post mortems without the corporate polish, plus the tooling change each one produced.',
            primary: 'Read the latest',
            secondary: 'Subscribe by email',
            layout: 'stacked',
          }),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'featured',
      'Featured posts',
      band(
        grid(280, 4, [
          postCard({
            kicker: 'Post mortem',
            title: 'Twenty minutes of retries',
            excerpt: 'A client library retried on 429 without jitter. Four thousand clients found the same second.',
            byline: 'Amara Okafor · 12 min read',
          }),
          postCard({
            kicker: 'Tooling',
            title: 'Grouping is a product decision',
            excerpt: 'Why we moved alert grouping out of the rules engine and into the incident model.',
            byline: 'Petra Lindqvist · 8 min read',
          }),
          postCard({
            kicker: 'Process',
            title: 'The first minute',
            excerpt: 'What a responder should do before they know anything, and why that is worth writing down.',
            byline: 'Ravi Dunmore · 6 min read',
          }),
        ]),
        { pad: 'lg' },
      ),
    ),
    section(
      'archive',
      'Archive',
      band(
        stack(
          6,
          sectionHead({
            kicker: 'Archive',
            title: 'Everything else, newest first.',
            action: 'RSS',
          }) +
            panel({
              title: '2026',
              inner: table(
                ['Title', 'Topic', 'Published', 'Read'],
                [
                  ['Grouping is a product decision', 'Tooling', '14 Nov', '8 min'],
                  ['Twenty minutes of retries', 'Post mortem', '02 Nov', '12 min'],
                  ['The first minute', 'Process', '21 Oct', '6 min'],
                  ['Status pages people actually read', 'Product', '09 Oct', '5 min'],
                  ['On call without a hero', 'Process', '27 Sep', '9 min'],
                ],
              ),
            }),
        ),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section(
      'subscribe',
      'Subscribe',
      band(
        card(
          split(
            stack(
              2,
              chip('Weekly') +
                subhead('One email, Tuesdays, only when there is a write up.', 'lg') +
                body('No product announcements. Unsubscribe in one click, we will not email you again.', 'muted'),
            ),
            el('div', { display: 'grid', 'justify-items': 'end' }, cta({ label: 'Subscribe', variant: 'primary', size: 'md' })),
            { gap: 6, startBasis: 320, endBasis: 160, align: 'center' },
          ),
          { pad: 6 },
        ),
        { pad: 'md' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'Kestrel · notes from the on call rotation.', columns: FOOTER_COLUMNS })),
  ],
});

/** Every page this template ships, in gallery order. */
export const pages = [landing, dashboard, blog];
