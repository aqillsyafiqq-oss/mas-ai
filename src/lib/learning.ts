import type { CardData, Entity, QuestionData } from './types';

export type ReviewRating = 'lupa' | 'sulit' | 'cukup' | 'mudah';
export interface ReviewData {
  rating: ReviewRating; reviewedAt: string; nextReviewAt: string; interval: number;
  repetitions: number; ease: number; previousInterval: number;
}
export interface QuizResult {
  score: number | null; correct: number; total: number; essayCount: number;
  topics: Record<string, {correct: number; total: number}>;
  details: {questionId: string; topic: string; correct: boolean | null; selected: number | string | null; answer: number | null}[];
}
const qualities: Record<ReviewRating, number> = { lupa: 1, sulit: 3, cukup: 4, mudah: 5 };

/** SM-2: quality 1/3/4/5. A lapse restarts at one day; successful intervals are
 * 1, 6, then round(previous interval × previous ease). Due dates use local calendar
 * days, preserving the time through DST. Ease is bounded at 1.3. */
export function scheduleReview(card: CardData, rating: ReviewRating, now = new Date()): {card: CardData; review: ReviewData} {
  const quality = qualities[rating];
  if (quality === undefined || !Number.isFinite(now.getTime())) throw new Error('Penilaian atau tanggal review tidak valid.');
  if (!Number.isInteger(card.repetitions) || card.repetitions < 0 || !Number.isFinite(card.interval) || card.interval < 0 || !Number.isFinite(card.ease) || card.ease < 1.3) throw new Error('Jadwal kartu rusak. Periksa kartu sebelum review.');
  const ease = Math.max(1.3, Math.round((card.ease + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)) * 100) / 100);
  const repetitions = quality < 3 ? 0 : card.repetitions + 1;
  const interval = quality < 3 || card.repetitions === 0 ? 1 : card.repetitions === 1 ? 6 : Math.max(1, Math.round(card.interval * card.ease));
  const due = new Date(now);
  due.setDate(due.getDate() + interval);
  if (!Number.isFinite(due.getTime())) throw new Error('Jadwal review melebihi rentang tanggal.');
  return {
    card: {...card, due: due.toISOString(), interval, repetitions, ease},
    review: {rating, reviewedAt: now.toISOString(), nextReviewAt: due.toISOString(), interval, repetitions, ease, previousInterval: card.interval},
  };
}
export function newCard(front: string, back: string): CardData {
  if (!front.trim() || !back.trim()) throw new Error('Pertanyaan dan jawaban wajib diisi.');
  if (front.length > 10000 || back.length > 20000) throw new Error('Teks kartu terlalu panjang.');
  return {front: front.trim(), back: back.trim(), due: new Date().toISOString(), interval: 0, repetitions: 0, ease: 2.5};
}
export function isDue(card: CardData, now = Date.now()): boolean {
  const date = Date.parse(card.due);
  return Number.isFinite(date) && date <= now;
}

export function validateQuestion(input: unknown): QuestionData {
  if (!input || typeof input !== 'object') throw new Error('Data soal harus berupa objek.');
  const value = input as Record<string, unknown>;
  const text = (key: string, max = 20000) => {
    if (typeof value[key] !== 'string' || !(value[key] as string).trim() || (value[key] as string).length > max) throw new Error(`Kolom ${key} soal tidak valid.`);
    return (value[key] as string).trim();
  };
  if (value.type !== 'mcq' && value.type !== 'essay') throw new Error('Tipe soal tidak dikenali.');
  if (!['mudah', 'sedang', 'sulit'].includes(String(value.difficulty))) throw new Error('Tingkat kesulitan tidak valid.');
  const prompt = text('prompt');
  const explanation = text('explanation');
  const topic = text('topic', 200);
  if (!Array.isArray(value.options)) throw new Error('Pilihan jawaban harus berupa daftar.');
  const options = value.options.map((option: unknown) => {
    if (typeof option !== 'string' || !option.trim() || option.length > 5000) throw new Error('Pilihan jawaban kosong atau terlalu panjang.');
    return option.trim();
  });
  if (value.type === 'mcq') {
    if (options.length < 2 || options.length > 6 || new Set(options.map(o => o.toLocaleLowerCase())).size !== options.length) throw new Error('Soal pilihan ganda harus memiliki 2–6 pilihan yang berbeda.');
    if (!Number.isInteger(value.answer) || Number(value.answer) < 0 || Number(value.answer) >= options.length) throw new Error('Kunci jawaban pilihan ganda tidak valid.');
  } else if (options.length !== 0 || value.answer !== null) {
    throw new Error('Soal esai harus memiliki options kosong dan answer null.');
  }
  return {prompt, type: value.type, options, answer: value.answer as number | null, explanation, topic, difficulty: value.difficulty as QuestionData['difficulty']};
}
export function scoreQuiz(questions: Pick<Entity<QuestionData>, 'id' | 'data'>[], answers: Record<string, string | number>): QuizResult {
  const result: QuizResult = {score: null, correct: 0, total: 0, essayCount: 0, topics: {}, details: []};
  if (new Set(questions.map(q => q.id)).size !== questions.length) throw new Error('ID soal duplikat.');
  for (const question of questions) {
    const data = validateQuestion(question.data);
    const selected = Object.hasOwn(answers, question.id) ? answers[question.id] : null;
    if (data.type === 'essay') {
      result.essayCount += 1;
      result.details.push({questionId: question.id, topic: data.topic, correct: null, selected, answer: null});
      continue;
    }
    const correct = typeof selected === 'number' && Number.isInteger(selected) && selected === data.answer;
    result.total += 1;
    result.correct += Number(correct);
    const topic = Object.hasOwn(result.topics, data.topic) ? result.topics[data.topic] : {correct: 0, total: 0};
    topic.total += 1;
    topic.correct += Number(correct);
    Object.defineProperty(result.topics, data.topic, {value: topic, writable: true, enumerable: true, configurable: true});
    result.details.push({questionId: question.id, topic: data.topic, correct, selected, answer: data.answer});
  }
  result.score = result.total > 0 ? Math.round(100 * result.correct / result.total) : null;
  return result;
}
function parseGenerated(text: string): unknown {
  if (text.length > 250000) throw new Error('Hasil AI terlalu besar. Kurangi jumlah keluaran.');
  const clean = text.trim().replace(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i, '$1');
  try { return JSON.parse(clean); } catch { throw new Error('AI menghasilkan JSON yang tidak valid. Tidak ada data yang disimpan. Coba lagi.'); }
}
function generatedList(text: string, key: string): unknown[] {
  const parsed = parseGenerated(text);
  const items = Array.isArray(parsed) ? parsed : parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>)[key] : null;
  if (!Array.isArray(items) || items.length === 0 || items.length > 100) throw new Error('Hasil AI harus berisi 1–100 item.');
  return items;
}
export function parseGeneratedCards(text: string): CardData[] {
  return generatedList(text, 'cards').map(value => {
    if (!value || typeof value !== 'object') throw new Error('Format kartu AI tidak valid.');
    const {front, back} = value as Record<string, unknown>;
    if (typeof front !== 'string' || typeof back !== 'string') throw new Error('Kartu AI tidak memiliki pertanyaan atau jawaban.');
    return {...newCard(front, back), generated: true};
  });
}
export function parseGeneratedQuestions(text: string): QuestionData[] {
  return generatedList(text, 'questions').map(validateQuestion);
}
