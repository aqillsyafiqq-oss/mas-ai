import { createContext, useContext } from 'react';
export type Route = 'dashboard'|'notebooks'|'tutor'|'summaries'|'mindmaps'|'flashcards'|'quizzes'|'library'|'calendar'|'stats'|'settings';
export interface AppContextValue {
  notify: (message:string,type?:'success'|'error'|'info')=>void;
  navigate: (route:Route)=>void;
  refresh: ()=>void;
  refreshKey: number;
  setNavigationGuard: (guard:(()=>Promise<void>)|null)=>void;
}
export const AppContext=createContext<AppContextValue|null>(null);
export function useApp(){const value=useContext(AppContext);if(!value)throw new Error('AppContext belum tersedia.');return value;}
