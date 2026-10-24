import { describe, expect, it } from 'vitest';
import { exportMapSvg, localDateKey, localDateTimeToIso, localDateTimeValue, monthCells, parseGeneratedMap, validateMap } from './maps';
import type { MapData } from './types';

const graph: MapData = { title: 'Belajar', nodes: [{id:'a',position:{x:0,y:0},data:{label:'Konsep utama'}},{id:'b',position:{x:200,y:120},data:{label:'Cabang'}}], edges: [{id:'ab',source:'a',target:'b'}] };
describe('mind-map validation and serialization', () => {
  it('round-trips editable graph data and removes unknown attributes', () => {
    expect(validateMap(JSON.parse(JSON.stringify(graph)))).toEqual(graph);
    expect(validateMap({...graph, script:'bad'})).not.toHaveProperty('script');
  });
  it('rejects dangling edges, duplicates, self loops, cycles and multiple parents', () => {
    expect(() => validateMap({...graph, edges:[{id:'x',source:'a',target:'missing'}]})).toThrow(/tidak ada/);
    expect(() => validateMap({...graph, nodes:[graph.nodes[0],graph.nodes[0]]})).toThrow(/duplikat/);
    expect(() => validateMap({...graph, edges:[{id:'aa',source:'a',target:'a'}]})).toThrow(/dirinya/);
    expect(() => validateMap({...graph, edges:[...graph.edges,{id:'ba',source:'b',target:'a'}]})).toThrow(/siklus/);
    expect(() => validateMap({...graph,nodes:[...graph.nodes,{id:'c',position:{x:1,y:1},data:{label:'C'}}],edges:[...graph.edges,{id:'cb',source:'c',target:'b'}]})).toThrow(/satu induk/);
  });
  it('rejects malformed coordinates, IDs, color injection and oversized graphs', () => {
    expect(() => validateMap({...graph,nodes:[{...graph.nodes[0],position:{x:Infinity,y:0}}]})).toThrow(/Posisi/);
    expect(() => validateMap({...graph,nodes:[{...graph.nodes[0],data:{label:'X',color:'url(https://example.com)'}}]})).toThrow(/Warna/);
    expect(() => validateMap({...graph,nodes:Array(251).fill(graph.nodes[0])})).toThrow(/maksimal/);
  });
  it('accepts fenced provider JSON while rejecting prose and malformed output', () => {
    expect(parseGeneratedMap('```json\n'+JSON.stringify(graph)+'\n```')).toEqual(graph);
    expect(() => parseGeneratedMap('Here is a mindmap')).toThrow(/JSON/);
  });
  it('escapes active content during SVG export', () => {
    const svg = exportMapSvg({...graph,title:'<script>bad</script>',nodes:graph.nodes.map(n => ({...n,data:{label:'<img onerror="bad">'}}))});
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('<img');
    expect(svg).not.toContain('foreignObject');
    expect(svg).toContain('&lt;script&gt;');
    expect(svg).toContain('&quot;bad&quot;');
  });
});

describe('calendar local time helpers', () => {
  it('round-trips local wall time instead of treating input as UTC', () => {
    const value = '2026-10-25T09:30';
    expect(localDateTimeValue(localDateTimeToIso(value))).toBe(value);
    expect(localDateKey(localDateTimeToIso(value))).toBe('2026-10-25');
  });
  it('rejects invalid calendar dates', () => {
    expect(() => localDateTimeToIso('2026-02-30T09:30')).toThrow();
    expect(() => localDateTimeToIso('2026-10-25')).toThrow();
  });
  it('lays out 42 local days beginning Monday across a year boundary', () => {
    const cells = monthCells(2026,0);
    expect(cells).toHaveLength(42);
    expect(cells[0].getDay()).toBe(1);
    expect(localDateKey(cells[0])).toBe('2025-12-29');
    expect(localDateKey(cells[41])).toBe('2026-02-08');
  });
});
