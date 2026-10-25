import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutosaveQueue, emptyNote, parseTags, safeLink, toMarkdown, validRecovery } from './notebook';

afterEach(() => { vi.useRealTimers(); });
describe('autosave durability', () => {
  it('coalesces edits and saves only the latest pending value', async () => {
    vi.useFakeTimers();
    const save = vi.fn(async (_value: string) => undefined); const journal = vi.fn();
    const queue = new AutosaveQueue(save, vi.fn(), journal, 100);
    queue.schedule('a'); queue.schedule('ab');
    expect(journal).toHaveBeenLastCalledWith('ab');
    await vi.advanceTimersByTimeAsync(100);
    expect(save).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledWith('ab'); expect(journal).toHaveBeenLastCalledWith(null);
  });
  it('serializes an edit that arrives while a previous save is running', async () => {
    let finish!: () => void;
    const first = new Promise<void>(resolve => { finish = resolve; });
    const saved: string[] = [];
    const queue = new AutosaveQueue<string>(async value => { saved.push(value); if (value === 'first') await first; }, vi.fn(), vi.fn(), 10000);
    queue.schedule('first'); const flushing = queue.flush(); queue.schedule('second');
    expect(saved).toEqual(['first']); finish(); await flushing;
    expect(saved).toEqual(['first', 'second']); queue.dispose();
  });
  it('preserves failed content and journal until a successful explicit retry', async () => {
    const save = vi.fn<(value: string) => Promise<void>>().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
    const state = vi.fn(); const journal = vi.fn(); const queue = new AutosaveQueue(save, state, journal, 10000);
    queue.schedule('important'); await expect(queue.flush()).rejects.toThrow('disk full');
    expect(journal).toHaveBeenLastCalledWith('important'); expect(state).toHaveBeenLastCalledWith('error', expect.any(Error));
    await queue.flush(); expect(save).toHaveBeenLastCalledWith('important'); expect(journal).toHaveBeenLastCalledWith(null);
  });
  it('retains the newest draft if an older in-flight write fails', async () => {
    let fail!: (error: Error) => void;
    const first = new Promise<void>((_resolve, reject) => { fail = reject; });
    const save = vi.fn<(value: string) => Promise<void>>().mockReturnValueOnce(first).mockResolvedValue(undefined);
    const journal = vi.fn(); const queue = new AutosaveQueue(save, vi.fn(), journal, 10000);
    queue.schedule('old'); const flushing = queue.flush(); queue.schedule('new'); fail(new Error('conflict'));
    await expect(flushing).rejects.toThrow('conflict'); expect(journal).toHaveBeenLastCalledWith('new');
    await queue.flush(); expect(save).toHaveBeenLastCalledWith('new'); expect(save).toHaveBeenCalledTimes(2);
  });
});
describe('note exports and untrusted input', () => {
  it('exports tables, checklists and math without losing structure', () => {
    const note = emptyNote('Aljabar'); note.content = { type: 'doc', content: [
      {type:'paragraph', content:[{type:'mathInline',attrs:{latex:'x^2'}}]},
      {type:'taskList',content:[{type:'taskItem',attrs:{checked:true},content:[{type:'paragraph',content:[{type:'text',text:'Pelajari'}]}]}]},
      {type:'table',content:[{type:'tableRow',content:[{type:'tableHeader',content:[{type:'paragraph',content:[{type:'text',text:'A|B'}]}]}]},{type:'tableRow',content:[{type:'tableCell',content:[{type:'paragraph',content:[{type:'text',text:'1'}]}]}]}]}
    ]};
    const output = toMarkdown(note); expect(output).toContain('$x^2$'); expect(output).toContain('- [x] Pelajari'); expect(output).toContain('| A\\|B |\n| --- |\n| 1 |');
  });
  it('rejects executable and malformed links', () => { expect(safeLink('javascript:alert(1)')).toBe(false); expect(safeLink('file:///etc/passwd')).toBe(false); expect(safeLink('https://example.com')).toBe(true); });
  it('validates recovery journals before rendering', () => { expect(validRecovery({revision:1,data:emptyNote()})).toBe(true); expect(validRecovery({revision:1,data:{title:'x',content:'html'}})).toBe(false); });
  it('normalizes tags without duplicates', () => { expect(parseTags(' fisika, math, fisika ,')).toEqual(['fisika','math']); });
});
