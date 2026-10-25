import type { MapData } from './types';

const MAX_NODES = 250;
const MAX_LABEL = 160;
const idPattern = /^[a-zA-Z0-9_-]{1,100}$/;
const colorPattern = /^#[0-9a-f]{6}$/i;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Data mind map harus berupa objek.');
  return value as Record<string, unknown>;
}

/** A forest is allowed: each node has at most one parent and no directed cycles. */
export function validateMap(value: unknown): MapData {
  const data = record(value);
  if (typeof data.title !== 'string' || !data.title.trim() || data.title.length > 200) throw new Error('Judul mind map wajib diisi, maksimal 200 karakter.');
  if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error('Mind map harus memiliki daftar nodes dan edges.');
  if (data.nodes.length > MAX_NODES || data.edges.length > MAX_NODES) throw new Error('Mind map maksimal 250 simpul dan 250 hubungan.');
  const ids = new Set<string>();
  const nodes = data.nodes.map((value) => {
    const node = record(value);
    const position = record(node.position);
    const info = record(node.data);
    if (typeof node.id !== 'string' || !idPattern.test(node.id) || ids.has(node.id)) throw new Error('ID simpul tidak valid atau duplikat.');
    ids.add(node.id);
    if (typeof info.label !== 'string' || !info.label.trim() || info.label.length > MAX_LABEL) throw new Error('Label simpul wajib diisi, maksimal 160 karakter.');
    if (typeof position.x !== 'number' || typeof position.y !== 'number' || !Number.isFinite(position.x) || !Number.isFinite(position.y) || Math.abs(position.x) > 100000 || Math.abs(position.y) > 100000) throw new Error('Posisi simpul tidak valid.');
    if (info.color !== undefined && (typeof info.color !== 'string' || !colorPattern.test(info.color))) throw new Error('Warna simpul harus berupa kode hex, misalnya #6366f1.');
    return { id: node.id, position: { x: position.x, y: position.y }, data: { label: info.label.trim(), ...(typeof info.color === 'string' ? { color: info.color } : {}) } };
  });
  const edgeIds = new Set<string>();
  const parentOf = new Map<string, string>();
  const edges = data.edges.map((value) => {
    const edge = record(value);
    if (typeof edge.id !== 'string' || !idPattern.test(edge.id) || edgeIds.has(edge.id)) throw new Error('ID hubungan tidak valid atau duplikat.');
    edgeIds.add(edge.id);
    if (typeof edge.source !== 'string' || typeof edge.target !== 'string' || !ids.has(edge.source) || !ids.has(edge.target)) throw new Error('Hubungan merujuk simpul yang tidak ada.');
    if (edge.source === edge.target) throw new Error('Simpul tidak dapat menjadi induk dirinya sendiri.');
    if (parentOf.has(edge.target)) throw new Error('Setiap simpul hanya boleh memiliki satu induk.');
    parentOf.set(edge.target, edge.source);
    return { id: edge.id, source: edge.source, target: edge.target };
  });
  for (const node of nodes) {
    const seen = new Set<string>();
    let cursor: string | undefined = node.id;
    while (cursor) {
      if (seen.has(cursor)) throw new Error('Hubungan membentuk siklus. Pilih hubungan induk–anak yang berbeda.');
      seen.add(cursor);
      cursor = parentOf.get(cursor);
    }
  }
  return { title: data.title.trim(), nodes, edges };
}

export function parseGeneratedMap(text: string): MapData {
  if (text.length > 250000) throw new Error('Respons mind map terlalu besar.');
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return validateMap(JSON.parse(trimmed)); }
  catch (error) { if (error instanceof SyntaxError) throw new Error('Gemini mengembalikan JSON tidak valid. Coba lagi dengan materi lebih singkat.'); throw error; }
}

function xml(value: string) { return value.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!); }

function wrapLabel(label: string): string[] {
  const words = label.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && `${line} ${word}`.length > 24) { lines.push(line); line = ''; }
    if (word.length > 24) { if (line) { lines.push(line); line = ''; } for (let i = 0; i < word.length; i += 24) lines.push(word.slice(i, i + 24)); }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}

/** Static SVG contains escaped text only: no foreignObject, scripts, or external assets. */
export function exportMapSvg(input: MapData): string {
  const map = validateMap(input);
  const width = 230;
  const nodeSizes = new Map(map.nodes.map(node => [node.id, Math.max(72, wrapLabel(node.data.label).length * 20 + 24)]));
  const minX = Math.min(0, ...map.nodes.map(n => n.position.x)) - 48;
  const minY = Math.min(0, ...map.nodes.map(n => n.position.y)) - 70;
  const maxX = Math.max(400, ...map.nodes.map(n => n.position.x + width)) + 48;
  const maxY = Math.max(200, ...map.nodes.map(n => n.position.y + nodeSizes.get(n.id)!)) + 48;
  const lookup = new Map(map.nodes.map(n => [n.id, n]));
  const edges = map.edges.map(edge => {
    const a = lookup.get(edge.source)!;
    const b = lookup.get(edge.target)!;
    const x1 = a.position.x + width / 2, y1 = a.position.y + nodeSizes.get(a.id)!;
    const x2 = b.position.x + width / 2, y2 = b.position.y;
    return `<path d="M ${x1} ${y1} C ${x1} ${(y1+y2)/2}, ${x2} ${(y1+y2)/2}, ${x2} ${y2}" fill="none" stroke="#a5b4fc" stroke-width="2"/>`;
  }).join('');
  const nodes = map.nodes.map(node => `<g transform="translate(${node.position.x} ${node.position.y})"><rect width="${width}" height="${nodeSizes.get(node.id)}" rx="14" fill="#172038" stroke="${node.data.color || '#818cf8'}" stroke-width="3"/><text x="${width / 2}" y="30" text-anchor="middle" fill="#f1f5f9" font-family="Segoe UI,Arial,sans-serif" font-size="14">${wrapLabel(node.data.label).map((line, i) => `<tspan x="${width / 2}" dy="${i === 0 ? 0 : 20}">${xml(line)}</tspan>`).join('')}</text></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${maxX-minX} ${maxY-minY}" width="${maxX-minX}" height="${maxY-minY}" role="img"><title>${xml(map.title)}</title><rect x="${minX}" y="${minY}" width="${maxX-minX}" height="${maxY-minY}" fill="#0b1020"/><text x="${minX+24}" y="${minY+34}" fill="#f1f5f9" font-family="Segoe UI,Arial,sans-serif" font-size="20">${xml(map.title)}</text>${edges}${nodes}</svg>`;
}

export function localDateKey(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (!Number.isFinite(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

export function localDateTimeValue(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return `${localDateKey(date)}T${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`;
}

export function localDateTimeToIso(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Tanggal dan waktu tidak valid.');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || localDateTimeValue(date) !== value) throw new Error('Waktu lokal tidak tersedia atau tanggal tidak valid.');
  return date.toISOString();
}

export function monthCells(year: number, month: number): Date[] {
  const first = new Date(year, month, 1, 12);
  const mondayOffset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => new Date(year, month, 1 - mondayOffset + index, 12));
}
