/**
 * Blueprint page layouts.
 *
 * A spec sheet mindset: square frames, tables over card grids, and headings that
 * stay close to their body copy. The landing opens on a live spec table because
 * that is what the audience wants before a screenshot.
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
  display,
  eyebrow,
  featureCard,
  footer,
  grid,
  headline,
  lead,
  meta,
  meter,
  nav,
  panel,
  priceCard,
  rule,
  section,
  sectionHead,
  split,
  stack,
  statTile,
  subhead,
  table,
} from '../page-kit';
import { TEMPLATE_ID } from './theme';

const BRAND = 'Rivet';

const LINKS = ['Platform', 'Pricing', 'Docs', 'Changelog'];

const FOOTER = [
  { title: 'Platform', links: ['Gateways', 'Schemas', 'Regions', 'Status'] },
  { title: 'Developers', links: ['Reference', 'SDKs', 'Changelog', 'Support'] },
];

/** Hero right side: a request spec, which is the most honest product shot here. */
function specCard(): string {
  return card(
    cluster(2, chip('v4 schema', 'neutral') + chip('stable')) +
      table(
        ['Field', 'Type', 'Req.'],
        [
          ['route_id', 'string', 'yes'],
          ['upstreams', 'array', 'yes'],
          ['timeout_ms', 'int', 'no'],
          ['retry', 'object', 'no'],
        ],
      ) +
      codeBlock([
        'POST /v4/routes',
        '  timeout_ms: 45000',
        '  retry: { attempts: 2 }',
      ]),
    { pad: 5 },
  );
}

export const landing = definePage({
  templateId: TEMPLATE_ID,
  kind: 'landing',
  name: 'Rivet landing',
  summary:
    'Split hero with a live schema table, four measured facts, three capability blocks and a spec level closing band.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Get a key' })),
    section(
      'hero',
      'Hero',
      band(
        split(
          stack(
            4,
            eyebrow('API gateway') +
              display('Every route, drawn before it is deployed.') +
              lead('Rivet turns your gateway config into a reviewable spec, diffs it against production and refuses the deploy if the two disagree.') +
              cluster(
                3,
                cta({ label: 'Get a key', variant: 'primary', size: 'lg' }) +
                  cta({ label: 'Read the reference', variant: 'ghost', size: 'lg' }),
              ),
          ),
          specCard(),
          { gap: 10, startBasis: 360, endBasis: 300, align: 'center' },
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'facts',
      'Measured facts',
      band(
        grid(160, 4, [
          statTile({ label: 'p99 added', value: '1.4ms', note: 'Rivet hop, eu-north-1' }),
          statTile({ label: 'Routes', value: '8,412', note: 'One control plane' }),
          statTile({ label: 'Regions', value: '14', note: 'Including 3 in APAC' }),
          statTile({ label: 'Uptime', value: '99.99%', note: 'Trailing 12 months' }),
        ]),
        { pad: 'sm', tone: 'muted', rule: 'both' },
      ),
    ),
    section(
      'capabilities',
      'Capabilities',
      band(
        stack(
          8,
          sectionHead({
            kicker: 'Capabilities',
            title: 'Three things a gateway has to get right.',
            copy: 'Each one is a config surface with a schema and a diff, not a dashboard with a toggle.',
          }) +
            grid(260, 4, [
              featureCard({
                title: 'Schema first',
                copy: 'Routes are typed. A field that changes type fails in review, not in production at 02:00.',
                glyph: 'code',
              }),
              featureCard({
                title: 'Diff before deploy',
                copy: 'Every change is compared with live traffic shape, and the delta is attached to the pull request.',
                glyph: 'layers',
              }),
              featureCard({
                title: 'Refuse the bad one',
                copy: 'A route without an upstream timeout is rejected at the door, with the field named.',
                glyph: 'shield',
              }),
            ]),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'anatomy',
      'Anatomy',
      band(
        split(
          stack(
            3,
            eyebrow('Anatomy of a route') +
              headline('One config file, four guarantees.') +
              body('Rivet compiles the file into a routing table you can read, plus the tests that prove the table matches. The file is the artifact; everything else is derived.', 'muted'),
          ),
          card(
            codeBlock([
              '# rivet.yaml',
              'route: checkout',
              'upstreams:',
              '  - name: checkout-a',
              '    weight: 90',
              '  - name: checkout-b',
              '    weight: 10',
              'timeout_ms: 45000',
              'retry:',
              '  attempts: 2',
              '  on: [502, 504]',
            ]),
            { pad: 4 },
          ),
          { gap: 8, startBasis: 320, endBasis: 320, align: 'center' },
        ),
        { pad: 'lg', tone: 'surface' },
      ),
    ),
    section(
      'cta',
      'Call to action',
      band(
        ctaBand({
          title: 'Run it against a staging gateway.',
          copy: 'Point Rivet at the config you already have. You get the spec and the diff, no traffic moved, in about four minutes.',
          primary: 'Start a trial',
          secondary: 'Book a review',
        }),
        { pad: 'lg', tone: 'inverse', rule: 'top' },
      ),
    ),
    section(
      'footer',
      'Footer',
      footer({
        brand: BRAND,
        note: 'A typed control plane for API gateways.',
        columns: FOOTER,
      }),
    ),
  ],
});

export const pricing = definePage({
  templateId: TEMPLATE_ID,
  kind: 'pricing',
  name: 'Rivet pricing',
  summary:
    'A three column price grid with the middle plan marked, a full feature comparison table and the small print in one band.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: LINKS, action: 'Get a key' })),
    section(
      'header-block',
      'Pricing header',
      band(
        stack(
          4,
          eyebrow('Pricing') +
            display('Priced per route, not per seat.') +
            lead('Every plan includes the schema compiler, the diff engine and the deploy guard. What changes is how many routes you can hold and how long the audit log keeps them.'),
        ),
        { pad: 'lg' },
      ),
    ),
    section(
      'plans',
      'Plans',
      band(
        grid(240, 4, [
          priceCard({
            name: 'Solo',
            price: '$0',
            cadence: 'forever',
            blurb: 'One gateway, fifty routes.',
            features: ['50 routes', 'Schema compiler', '7 day audit log', 'Community support'],
            action: 'Start free',
          }),
          priceCard({
            name: 'Team',
            price: '$240',
            cadence: '/ month',
            blurb: 'For a platform group of any size.',
            features: [
              'Unlimited routes',
              'Deploy guard and diff',
              '13 month audit log',
              'SSO and role scopes',
              'Slack escalation',
            ],
            action: 'Start a trial',
            featured: true,
            badge: 'Most teams',
          }),
          priceCard({
            name: 'Enterprise',
            price: 'Talk',
            cadence: 'annual',
            blurb: 'Regulated or multi region.',
            features: [
              'Everything in Team',
              'Private control plane',
              'Region pinning',
              'Signed builds',
              'Named engineer',
            ],
            action: 'Contact us',
          }),
        ]),
        { pad: 'md', tone: 'surface' },
      ),
    ),
    section(
      'comparison',
      'Comparison',
      band(
        panel({
          title: 'Every limit, side by side',
          action: 'Download as CSV',
          inner: table(
            ['Limit', 'Solo', 'Team', 'Enterprise'],
            [
              ['Routes', '50', 'Unlimited', 'Unlimited'],
              ['Environments', '1', 'Unlimited', 'Unlimited'],
              ['Audit retention', '7 days', '13 months', 'Configurable'],
              ['Deploy guard', 'yes', 'yes', 'yes'],
              ['SSO', 'no', 'yes', 'yes'],
              ['Private control plane', 'no', 'no', 'yes'],
              ['Support', 'Community', 'Email, 1 day', 'Named engineer'],
            ],
          ),
        }),
        { pad: 'md' },
      ),
    ),
    section(
      'smallprint',
      'Small print',
      band(
        grid(280, 6, [
          stack(
            2,
            subhead('What counts as a route') +
              body('One route is one path pattern plus its upstream set. A path with three weighted upstreams is still one route.', 'muted'),
          ),
          stack(
            2,
            subhead('Billing period') +
              body('Month to month, or annual at ten months. Overage is never charged silently: the deploy that would cross a limit is refused instead.', 'muted'),
          ),
          stack(
            2,
            subhead('Leaving') +
              body('Export the compiled table, the diffs and the audit log as JSON. There is no lock in and no exit interview.', 'muted'),
          ),
        ]),
        { pad: 'lg', tone: 'muted', rule: 'top' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'A typed control plane for API gateways.', columns: FOOTER })),
  ],
});

export const dashboard = definePage({
  templateId: TEMPLATE_ID,
  kind: 'dashboard',
  name: 'Rivet dashboard',
  summary:
    'A gateway control room: four counters, a route table with latency, a weight meter and the deploy log.',
  sections: [
    section('header', 'Header', nav({ brand: BRAND, links: ['Overview', 'Routes', 'Diffs', 'Audit'], action: 'New route' })),
    section(
      'toolbar',
      'Toolbar',
      band(
        cluster(
          3,
          chip('eu-north-1') +
            chip('us-east-1', 'neutral') +
            meta('Last deploy 6 minutes ago by a.okafor') +
            cta({ label: 'Review 2 diffs', variant: 'secondary', size: 'sm' }),
          { 'justify-content': 'space-between' },
        ),
        { pad: 'sm' },
      ),
    ),
    section(
      'counters',
      'Counters',
      band(
        grid(180, 4, [
          statTile({ label: 'Requests / s', value: '14.2k', note: '+8% versus yesterday' }),
          statTile({ label: 'p99 latency', value: '184ms', note: 'Budget 250ms' }),
          statTile({ label: '5xx rate', value: '0.04%', note: 'Within SLO' }),
          statTile({ label: 'Open diffs', value: '2', note: '1 needs a schema fix' }),
        ]),
        { pad: 'sm' },
      ),
    ),
    section(
      'routes',
      'Route table',
      band(
        panel({
          title: 'Routes by traffic',
          action: 'All 8,412',
          inner: table(
            ['Route', 'Upstreams', 'p99', '5xx', 'Guard'],
            [
              ['checkout', '2 weighted', '184ms', '0.02%', 'passing'],
              ['search', '4 weighted', '92ms', '0.00%', 'passing'],
              ['billing/webhook', '1', '410ms', '0.11%', 'timeout missing'],
              ['catalog', '3 weighted', '61ms', '0.00%', 'passing'],
            ],
          ),
        }),
        { pad: 'sm' },
      ),
    ),
    section(
      'shape',
      'Traffic shape',
      band(
        grid(
          380,
          4,
          [
            panel({
              title: 'Upstream weight, checkout',
              action: 'Rebalance',
              inner: stack(4, meter('checkout-a', 90) + meter('checkout-b', 10) + rule(2) + meta('Weights follow the last green deploy, not a timer.')),
            }),
            panel({
              title: 'Deploy log',
              action: 'Audit',
              inner: table(
                ['When', 'Change', 'Result'],
                [
                  ['06m', '#1842 timeout 30s → 45s', 'applied'],
                  ['2h', '#1841 retry on 504', 'refused'],
                  ['5h', '#1840 add catalog-c', 'applied'],
                ],
              ),
            }),
          ],
          { 'align-items': 'start' },
        ),
        { pad: 'sm', tone: 'muted', rule: 'top' },
      ),
    ),
    section('footer', 'Footer', footer({ brand: BRAND, note: 'Rivet control plane · eu-north-1', columns: [] })),
  ],
});

/** Every page this template ships, in gallery order. */
export const pages = [landing, pricing, dashboard];
