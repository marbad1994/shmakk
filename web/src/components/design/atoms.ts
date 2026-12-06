/**
 * The atom palette: the building blocks every component is made from.
 *
 * Atoms are plain, single-root HTML with inline styles, so the moment one lands
 * on the canvas it is a normal element: the select/drag/resize tools and the
 * element editor's colour and style fields all work on it with nothing extra to
 * learn. Nothing here needs writing by hand, and nothing here runs a script.
 *
 * The markup is deliberately neutral (grey ink, one accent, system faces) so an
 * atom looks reasonable in any page and still inherits the page's own styles
 * where it does not specify one. Inline styles are the whole point: they are
 * what the editor surfaces as editable rows.
 */

export type AtomGroup = 'layout' | 'text' | 'media' | 'form' | 'content';

export interface Atom {
  /** Stable id, also stamped as data-component so bulk replace can find it. */
  id: string;
  name: string;
  group: AtomGroup;
  description: string;
  /** Single-root HTML fragment. Inline styled, script free. */
  markup: string;
}

const INK = '#1f2937';
const MUTED = '#6b7280';
const LINE = '#e5e7eb';
const ACCENT = '#6d5cff';

const box = (extra = '') =>
  `<div style="box-sizing:border-box;padding:24px;border:1px solid ${LINE};border-radius:12px;background:#ffffff;${extra}">Box</div>`;

export const ATOMS: Atom[] = [
  // ── layout ────────────────────────────────────────────────────────────────
  { id: 'box', name: 'Box', group: 'layout', description: 'A plain container with padding and a border.', markup: box() },
  { id: 'section', name: 'Section', group: 'layout', description: 'A full-width band for a page section.', markup: `<section style="box-sizing:border-box;padding:48px 32px;background:#f9fafb;">Section</section>` },
  { id: 'row', name: 'Row', group: 'layout', description: 'Children laid out left to right.', markup: `<div style="box-sizing:border-box;display:flex;flex-direction:row;gap:16px;align-items:center;padding:12px;border:1px dashed ${LINE};border-radius:12px;"><span style="color:${MUTED};font-size:13px;">Row</span></div>` },
  { id: 'column', name: 'Column', group: 'layout', description: 'Children stacked top to bottom.', markup: `<div style="box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:12px;border:1px dashed ${LINE};border-radius:12px;"><span style="color:${MUTED};font-size:13px;">Column</span></div>` },
  { id: 'grid-2', name: '2 columns', group: 'layout', description: 'Two equal columns.', markup: `<div style="box-sizing:border-box;display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:12px;border:1px dashed ${LINE};border-radius:12px;"><div style="min-height:40px;border:1px solid ${LINE};border-radius:8px;"></div><div style="min-height:40px;border:1px solid ${LINE};border-radius:8px;"></div></div>` },
  { id: 'grid-3', name: '3 columns', group: 'layout', description: 'Three equal columns.', markup: `<div style="box-sizing:border-box;display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;padding:12px;border:1px dashed ${LINE};border-radius:12px;"><div style="min-height:40px;border:1px solid ${LINE};border-radius:8px;"></div><div style="min-height:40px;border:1px solid ${LINE};border-radius:8px;"></div><div style="min-height:40px;border:1px solid ${LINE};border-radius:8px;"></div></div>` },
  { id: 'card', name: 'Card', group: 'layout', description: 'A raised surface for a piece of content.', markup: `<div style="box-sizing:border-box;padding:20px;border:1px solid ${LINE};border-radius:14px;background:#ffffff;box-shadow:0 1px 3px rgba(0,0,0,0.08);max-width:320px;">Card</div>` },
  { id: 'spacer', name: 'Spacer', group: 'layout', description: 'Empty vertical space.', markup: `<div style="height:32px;" aria-hidden="true"></div>` },
  { id: 'divider', name: 'Divider', group: 'layout', description: 'A horizontal rule.', markup: `<hr style="border:0;border-top:1px solid ${LINE};margin:16px 0;">` },

  // ── text ──────────────────────────────────────────────────────────────────
  { id: 'heading', name: 'Heading', group: 'text', description: 'A page or section title.', markup: `<h1 style="margin:0;color:${INK};font-size:40px;font-weight:700;line-height:1.1;">Heading</h1>` },
  { id: 'subheading', name: 'Subheading', group: 'text', description: 'A second-level title.', markup: `<h2 style="margin:0;color:${INK};font-size:24px;font-weight:600;line-height:1.25;">Subheading</h2>` },
  { id: 'paragraph', name: 'Paragraph', group: 'text', description: 'A block of body copy.', markup: `<p style="margin:0;color:${MUTED};font-size:16px;line-height:1.6;">Write a few sentences of body copy here.</p>` },
  { id: 'label', name: 'Label', group: 'text', description: 'A small caption above a field.', markup: `<label style="display:block;margin:0;color:${MUTED};font-size:13px;font-weight:500;">Label</label>` },
  { id: 'link', name: 'Link', group: 'text', description: 'Inline text that links somewhere.', markup: `<a href="#" style="color:${ACCENT};font-size:15px;text-decoration:none;">Link text</a>` },
  { id: 'quote', name: 'Quote', group: 'text', description: 'A pulled-out quotation.', markup: `<blockquote style="margin:0;padding:12px 20px;border-left:3px solid ${ACCENT};color:${MUTED};font-size:16px;line-height:1.6;">Something worth quoting.</blockquote>` },

  // ── media ─────────────────────────────────────────────────────────────────
  { id: 'image', name: 'Image', group: 'media', description: 'A placeholder image, swapped for a real asset.', markup: `<img alt="Placeholder" src="https://placehold.co/400x240/e5e7eb/6b7280?text=Image" style="display:block;max-width:100%;border-radius:12px;">` },
  { id: 'avatar', name: 'Avatar', group: 'media', description: 'A round profile image.', markup: `<img alt="Avatar" src="https://placehold.co/96x96/e5e7eb/6b7280?text=A" style="display:block;width:48px;height:48px;border-radius:9999px;object-fit:cover;">` },
  { id: 'icon', name: 'Icon', group: 'media', description: 'A small inline SVG icon.', markup: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle></svg>` },
  { id: 'video', name: 'Video', group: 'media', description: 'An embedded video player.', markup: `<video controls style="display:block;max-width:100%;border-radius:12px;background:#000;" poster="https://placehold.co/480x270/e5e7eb/6b7280?text=Video"></video>` },

  // ── form ──────────────────────────────────────────────────────────────────
  { id: 'button', name: 'Button', group: 'form', description: 'The primary call to action.', markup: `<button type="button" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 20px;border:0;border-radius:10px;background:${ACCENT};color:#ffffff;font-size:15px;font-weight:600;cursor:pointer;">Button</button>` },
  { id: 'button-secondary', name: 'Button · secondary', group: 'form', description: 'A quieter, outlined button.', markup: `<button type="button" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:10px 20px;border:1px solid ${LINE};border-radius:10px;background:#ffffff;color:${INK};font-size:15px;font-weight:600;cursor:pointer;">Button</button>` },
  { id: 'input', name: 'Text input', group: 'form', description: 'A single-line field.', markup: `<input type="text" placeholder="Type here" style="box-sizing:border-box;width:100%;max-width:320px;padding:10px 14px;border:1px solid ${LINE};border-radius:10px;font-size:15px;color:${INK};background:#ffffff;">` },
  { id: 'textarea', name: 'Text area', group: 'form', description: 'A multi-line field.', markup: `<textarea rows="4" placeholder="Write something longer" style="box-sizing:border-box;width:100%;max-width:320px;padding:10px 14px;border:1px solid ${LINE};border-radius:10px;font-size:15px;color:${INK};background:#ffffff;resize:vertical;"></textarea>` },
  { id: 'select', name: 'Select', group: 'form', description: 'A dropdown list.', markup: `<select style="box-sizing:border-box;width:100%;max-width:320px;padding:10px 14px;border:1px solid ${LINE};border-radius:10px;font-size:15px;color:${INK};background:#ffffff;"><option>Option one</option><option>Option two</option></select>` },
  { id: 'checkbox', name: 'Checkbox', group: 'form', description: 'A labelled tick box.', markup: `<label style="display:inline-flex;align-items:center;gap:8px;font-size:15px;color:${INK};"><input type="checkbox" style="accent-color:${ACCENT};">Remember me</label>` },
  { id: 'radio', name: 'Radio', group: 'form', description: 'A labelled radio option.', markup: `<label style="display:inline-flex;align-items:center;gap:8px;font-size:15px;color:${INK};"><input type="radio" name="atom-radio" style="accent-color:${ACCENT};">One choice</label>` },
  { id: 'field', name: 'Field', group: 'form', description: 'A label and input together.', markup: `<div style="display:flex;flex-direction:column;gap:6px;max-width:320px;"><label style="color:${MUTED};font-size:13px;font-weight:500;">Label</label><input type="text" placeholder="Type here" style="box-sizing:border-box;width:100%;padding:10px 14px;border:1px solid ${LINE};border-radius:10px;font-size:15px;color:${INK};background:#ffffff;"></div>` },
  { id: 'form', name: 'Form', group: 'form', description: 'A grouped set of fields and a submit button.', markup: `<form style="display:flex;flex-direction:column;gap:16px;max-width:360px;"><input type="text" placeholder="Name" style="box-sizing:border-box;width:100%;padding:10px 14px;border:1px solid ${LINE};border-radius:10px;font-size:15px;"><input type="email" placeholder="Email" style="box-sizing:border-box;width:100%;padding:10px 14px;border:1px solid ${LINE};border-radius:10px;font-size:15px;"><button type="submit" style="padding:10px 20px;border:0;border-radius:10px;background:${ACCENT};color:#ffffff;font-size:15px;font-weight:600;cursor:pointer;">Submit</button></form>` },

  // ── content ───────────────────────────────────────────────────────────────
  { id: 'badge', name: 'Badge', group: 'content', description: 'A small pill for status or tags.', markup: `<span style="display:inline-block;padding:4px 12px;border-radius:9999px;background:#eef2ff;color:${ACCENT};font-size:13px;font-weight:600;">New</span>` },
  { id: 'list', name: 'List', group: 'content', description: 'A bulleted list.', markup: `<ul style="margin:0;padding-left:22px;color:${MUTED};font-size:16px;line-height:1.8;"><li>First item</li><li>Second item</li><li>Third item</li></ul>` },
  { id: 'list-item', name: 'List item', group: 'content', description: 'One item for a list.', markup: `<li style="color:${MUTED};font-size:16px;line-height:1.8;">List item</li>` },
  { id: 'table', name: 'Table', group: 'content', description: 'A simple data table.', markup: `<table style="border-collapse:collapse;width:100%;max-width:480px;font-size:14px;color:${INK};"><thead><tr><th style="text-align:left;padding:10px 14px;border-bottom:1px solid ${LINE};color:${MUTED};">Column</th><th style="text-align:left;padding:10px 14px;border-bottom:1px solid ${LINE};color:${MUTED};">Value</th></tr></thead><tbody><tr><td style="padding:10px 14px;border-bottom:1px solid ${LINE};">A</td><td style="padding:10px 14px;border-bottom:1px solid ${LINE};">1</td></tr><tr><td style="padding:10px 14px;border-bottom:1px solid ${LINE};">B</td><td style="padding:10px 14px;border-bottom:1px solid ${LINE};">2</td></tr></tbody></table>` },
  { id: 'nav', name: 'Nav bar', group: 'content', description: 'A simple top navigation.', markup: `<nav style="display:flex;align-items:center;gap:24px;padding:14px 20px;border-bottom:1px solid ${LINE};"><span style="font-size:16px;font-weight:700;color:${INK};">Logo</span><a href="#" style="color:${MUTED};font-size:14px;text-decoration:none;">Home</a><a href="#" style="color:${MUTED};font-size:14px;text-decoration:none;">About</a><a href="#" style="color:${MUTED};font-size:14px;text-decoration:none;">Contact</a></nav>` },
  { id: 'footer', name: 'Footer', group: 'content', description: 'A closing band with a small note.', markup: `<footer style="padding:24px 32px;border-top:1px solid ${LINE};color:${MUTED};font-size:13px;text-align:center;">Footer note</footer>` },
];

export const ATOM_GROUPS: { id: AtomGroup; label: string }[] = [
  { id: 'layout', label: 'Layout' },
  { id: 'text', label: 'Text' },
  { id: 'media', label: 'Media' },
  { id: 'form', label: 'Form' },
  { id: 'content', label: 'Content' },
];

export function atomById(id: string): Atom | undefined {
  return ATOMS.find((a) => a.id === id);
}
