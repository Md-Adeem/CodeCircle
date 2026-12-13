import { create } from 'zustand';
export type Theme = 'light' | 'dark';
export function initialTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}
export const useTheme = create<{theme:Theme; toggle:()=>void}>((set,get)=>({
  theme: initialTheme(),
  toggle: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark',theme==='dark');
    try { localStorage.setItem('codecircle-theme',theme); } catch { /* private mode */ }
    set({theme});
  },
}));
