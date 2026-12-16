export type Mode = 'reading' | 'focus';
export type Filter = 'all' | 'headings' | 'links' | 'buttons' | 'controls';
export interface Item {
  id: number; name: string; role: string; states: string[]; description: string;
  level?: number; lang: string; announcement: string; reasons: string[];
}
export interface Finding {
  id: number; element: string; kind: 'problem' | 'review'; title: string;
  preview?: string; evidence: string; impact: string; fix: string; example: string;
  exampleLanguage?: 'CSS';
}
export interface Snapshot { type: 'snapshot'; current: Item | null; currentFindingId?: number; located: Item | null; index: number; total: number; findings: Finding[]; scan: number; warnings: string[]; mode: Mode }
export type Command = { type: 'start'; mode: Mode; filter: Filter } | { type: 'mode'; mode: Mode } | { type: 'filter'; filter: Filter } | { type: 'move'; direction: number } | { type: 'locate'; id: number } | { type: 'resume' } | { type: 'recheck' } | { type: 'stop' };
