export type EntityKind = 'subjects' | 'notebooks' | 'sections' | 'notes' | 'tags' | 'attachments' | 'conversations' | 'summaries' | 'decks' | 'cards' | 'reviews' | 'quizzes' | 'questions' | 'attempts' | 'mindmaps' | 'sessions' | 'settings';
export interface Entity<T = Record<string, unknown>> { id: string; parentId: string | null; data: T; createdAt: string; updatedAt: string; revision: number; deletedAt: string | null }
export interface Named { title: string; archived?: boolean }
export interface NoteData extends Named { content: Record<string, unknown>; text: string; tags: string[]; generated?: boolean; version: number }
export interface AttachmentData extends Named { filename: string; mime: string; size: number; hash: string; path: string; text: string; sources: {label: string; text: string}[]; extraction: string }
export interface Source { id: string; kind: 'notes' | 'attachments'; title: string }
export interface CardData { front: string; back: string; due: string; interval: number; repetitions: number; ease: number; generated?: boolean }
export interface QuestionData { prompt: string; type: 'mcq' | 'essay'; options: string[]; answer: number | null; explanation: string; topic: string; difficulty: 'mudah' | 'sedang' | 'sulit' }
export interface MapData extends Named { nodes: {id: string; position: {x:number;y:number}; data: {label:string;color?:string}}[]; edges: {id:string;source:string;target:string}[] }
export interface SessionData extends Named { start: string; end: string; type: 'belajar' | 'ujian' | 'tenggat' | 'review'; completed: boolean; subjectId?: string }
export interface ListOptions { parentId?: string; query?: string; limit?: number; offset?: number; includeDeleted?: boolean }
export interface AiRequest { operation: 'tutor' | 'summary' | 'cards' | 'quiz' | 'mindmap' | 'essay'; prompt: string; mode: 'interactive' | 'direct'; language: 'id' | 'en'; sources: Source[]; consent: boolean }
export interface AiResult { text: string; citations: {id:string;title:string;label:string;excerpt:string}[]; model: string; inputTokens?: number; outputTokens?: number }
export interface AiConfig { hasKey: boolean; model: string; freeTierConfirmed: boolean; language: 'id' | 'en' }
