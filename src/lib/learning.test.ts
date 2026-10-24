import { describe, expect, it } from 'vitest';
import { isDue, newCard, parseGeneratedCards, parseGeneratedQuestions, scheduleReview, scoreQuiz, validateQuestion } from './learning';
import type { QuestionData } from './types';
const question: QuestionData = {prompt:'2 + 2?', type:'mcq', options:['3','4'], answer:1, explanation:'2 ditambah 2 sama dengan 4.', topic:'Aritmetika', difficulty:'mudah'};
describe('SM-2 scheduling', () => {
  it('follows first, second and subsequent intervals while recording full state', () => {
    const now = new Date('2026-04-06T09:00:00Z');
    const first = scheduleReview(newCard('Apa?', 'Jawaban'), 'cukup', now);
    expect(first.card).toMatchObject({interval:1, repetitions:1, ease:2.5});
    const second = scheduleReview(first.card, 'cukup', now);
    expect(second.card.interval).toBe(6);
    const third = scheduleReview(second.card, 'cukup', now);
    expect(third.card.interval).toBe(15);
    expect(third.review.previousInterval).toBe(6);
    expect(third.review.nextReviewAt).toBe(third.card.due);
  });
  it('resets a lapse and does not allow ease below 1.3', () => {
    const card = {...newCard('a','b'), repetitions:8, interval:100, ease:1.3};
    expect(scheduleReview(card, 'lupa').card).toMatchObject({repetitions:0, interval:1, ease:1.3});
  });
  it('distinguishes easy and difficult reviews and rejects corrupt states', () => {
    const card = newCard('a','b');
    expect(scheduleReview(card, 'mudah').card.ease).toBe(2.6);
    expect(scheduleReview(card, 'sulit').card.ease).toBe(2.36);
    expect(() => scheduleReview({...card, interval:NaN}, 'cukup')).toThrow();
    expect(isDue({...card, due:'bad'})).toBe(false);
    expect(isDue({...card, due:'2020-01-01T00:00:00Z'}, Date.parse('2021-01-01'))).toBe(true);
  });
});
describe('deterministic quiz grading', () => {
  it('grades only MCQ, counts unanswered as wrong, and keeps essays ungraded', () => {
    const essay: QuestionData = {...question, type:'essay', options:[], answer:null};
    const result = scoreQuiz([{id:'a',data:question},{id:'b',data:question},{id:'e',data:essay}], {a:1,e:'My answer'});
    expect(result).toMatchObject({score:50,correct:1,total:2,essayCount:1});
    expect(result.topics.Aritmetika).toEqual({correct:1,total:2});
    expect(result.details[2].correct).toBeNull();
  });
  it('does not coerce textual answer indexes and gives no fake essay score', () => {
    expect(scoreQuiz([{id:'a',data:question}],{a:'1'}).score).toBe(0);
    expect(scoreQuiz([{id:'a',data:{...question,type:'essay',options:[],answer:null}}],{}).score).toBeNull();
  });
  it('rejects missing answer keys and duplicate IDs', () => {
    expect(() => validateQuestion({...question,answer:null})).toThrow();
    expect(() => scoreQuiz([{id:'a',data:question},{id:'a',data:question}],{})).toThrow();
  });
  it('handles untrusted topic names without prototype mutation', () => {
    const result = scoreQuiz([{id:'a',data:{...question,topic:'__proto__'}}],{a:1});
    expect(Object.getPrototypeOf(result.topics)).toBe(Object.prototype);
    expect(Object.hasOwn(result.topics,'__proto__')).toBe(true);
  });
});
describe('untrusted AI output', () => {
  it('accepts fenced JSON and preserves editable cards', () => {
    const cards = parseGeneratedCards('```json\n{"cards":[{"front":"F","back":"B"}]}\n```');
    expect(cards[0]).toMatchObject({front:'F',back:'B',generated:true,interval:0});
  });
  it('rejects malformed cards, prose, empty batches and oversized output', () => {
    for (const text of ['hello','[]','{"cards":[{"front":"F"}]}','{"cards":[{"front":"","back":"B"}]}','a'.repeat(250001)]) expect(() => parseGeneratedCards(text)).toThrow();
  });
  it('validates answer indexes and options before accepting quiz output', () => {
    expect(parseGeneratedQuestions(JSON.stringify({questions:[question]}))).toEqual([question]);
    expect(() => parseGeneratedQuestions(JSON.stringify([{...question,answer:9}]))).toThrow();
    expect(() => parseGeneratedQuestions(JSON.stringify([{...question,options:['same','SAME']}]))).toThrow();
    expect(() => parseGeneratedQuestions(JSON.stringify([{...question,difficulty:'impossible'}]))).toThrow();
  });
});
