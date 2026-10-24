import type { NoteData } from './types';

export const emptyNote = (title = 'Halaman baru'): NoteData => ({ title, content: { type: 'doc', content: [{ type: 'paragraph' }] }, text: '', tags: [], version: 1 });

export type SaveState = 'saved' | 'pending' | 'saving' | 'error';

/** A single-writer queue: never let an old response overwrite a newer edit. */
export class AutosaveQueue<T> {
  private pending: T | undefined;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private save: (value: T) => Promise<void>, private state: (value: SaveState, error?: unknown) => void, private journal: (value: T | null) => void, private delay = 650) {}
  schedule(value: T) {
    this.pending = value;
    this.state('pending');
    try { this.journal(value); } catch (error) { this.state('error', error); }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush().catch(() => undefined); }, this.delay);
  }
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) { await this.running; if (this.pending !== undefined) return this.flush(); return; }
    if (this.pending === undefined) return;
    this.running = this.drain();
    try { await this.running; } finally { this.running = null; }
  }
  private async drain() {
    while (this.pending !== undefined) {
      const value = this.pending;
      this.pending = undefined;
      this.state('saving');
      try {
        await this.save(value);
        if (this.pending === undefined) { this.journal(null); this.state('saved'); }
      } catch (error) {
        if (this.pending === undefined) this.pending = value;
        this.state('error', error);
        throw error;
      }
    }
  }
  dispose() { clearTimeout(this.timer); void this.flush().catch(() => undefined); }
}

type DocNode = { type?: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: DocNode[] };
function inline(node: DocNode): string {
  if (node.type === 'hardBreak') return '  \n';
  if (node.type === 'mathInline' || node.type === 'inlineMath') return `$${String(node.attrs?.latex ?? '')}$`;
  if (node.type === 'image') return `![${String(node.attrs?.alt ?? 'Gambar').replace(/]/g, '\\]')}](mas-ai-attachment:${String(node.attrs?.attachmentId ?? '')})`;
  let value = node.text?.replace(/[\\`*_[\]<>]/g, '\\$&') ?? (node.content ?? []).map(inline).join('');
  for (const mark of node.marks ?? []) {
    if (mark.type === 'bold') value = `**${value}**`;
    if (mark.type === 'italic') value = `*${value}*`;
    if (mark.type === 'strike') value = `~~${value}~~`;
    if (mark.type === 'code') value = `\`${node.text?.replace(/`/g, '\\`') ?? value}\``;
    if (mark.type === 'link' && safeLink(String(mark.attrs?.href ?? ''))) value = `[${value}](${String(mark.attrs?.href).replace(/[()\s]/g, encodeURIComponent)})`;
    if (mark.type === 'highlight') value = `==${value}==`;
    if (mark.type === 'underline') value = `<u>${value}</u>`;
  }
  return value;
}
function block(node: DocNode): string {
  const children = node.content ?? [];
  switch (node.type) {
    case 'doc': return children.map(block).join('\n\n');
    case 'heading': return `${'#'.repeat(Math.max(1, Math.min(6, Number(node.attrs?.level) || 1)))} ${children.map(inline).join('')}`;
    case 'paragraph': return children.map(inline).join('');
    case 'codeBlock': {
      const code = children.map(n => n.text ?? '').join('');
      const fence = '`'.repeat(Math.max(3, ...(code.match(/`+/g) ?? []).map(v => v.length + 1)));
      return `${fence}${String(node.attrs?.language ?? '')}\n${code}\n${fence}`;
    }
    case 'bulletList': case 'orderedList': case 'taskList': return children.map((child, index) => {
      const prefix = node.type === 'orderedList' ? `${Number(node.attrs?.start ?? 1) + index}. ` : node.type === 'taskList' ? `- [${child.attrs?.checked ? 'x' : ' '}] ` : '- ';
      return prefix + (child.content ?? []).map(block).join('\n').replace(/\n/g, '\n' + ' '.repeat(prefix.length));
    }).join('\n');
    case 'blockquote': return children.map(block).join('\n\n').split('\n').map(line => `> ${line}`).join('\n');
    case 'horizontalRule': return '---';
    case 'table': {
      const rows = children.map(row => (row.content ?? []).map(cell => (cell.content ?? []).map(block).join('<br>').replace(/\n/g, '<br>').replace(/\|/g, '\\|')));
      if (!rows.length) return '';
      const row = (cells: string[]) => `| ${cells.join(' | ')} |`;
      return [row(rows[0]), row(rows[0].map(() => '---')), ...rows.slice(1).map(row)].join('\n');
    }
    case 'mathBlock': case 'blockMath': return `$$\n${String(node.attrs?.latex ?? '')}\n$$`;
    case 'image': return inline(node);
    default: return children.map(block).join('\n') || inline(node);
  }
}
export function toMarkdown(note: NoteData): string {
  const tags = note.tags.length ? `\n\nTag: ${note.tags.join(', ')}` : '';
  return `# ${note.title.replace(/[\r\n]/g, ' ')}\n\n${block(note.content as DocNode)}${tags}\n`;
}
export function safeLink(value: string): boolean {
  try { const url = new URL(value); return ['https:', 'http:', 'mailto:'].includes(url.protocol); } catch { return false; }
}
export function parseTags(value: string): string[] { return [...new Set(value.split(',').map(s => s.trim()).filter(Boolean))].slice(0, 30); }
export function validRecovery(value: unknown): value is { revision: number; data: NoteData } {
  if (!value || typeof value !== 'object') return false;
  const v = value as {revision?: unknown; data?: Partial<NoteData>};
  return typeof v.revision === 'number' && !!v.data && typeof v.data.title === 'string' && typeof v.data.text === 'string' && Array.isArray(v.data.tags) && v.data.tags.every(t => typeof t === 'string') && v.data.content?.type === 'doc' && v.data.version === 1;
}
