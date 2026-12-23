import { createContext, useContext } from 'react';

export type Ask = {
  title: string;
  text?: string;
  ok?: string;
  danger?: boolean;
  input?: { label: string; placeholder?: string; value?: string; required?: boolean; max?: number; long?: boolean };
};
export type Dialogs = {
  /** Вопрос «да или нет». */
  confirm: (ask: string | Ask) => Promise<boolean>;
  /** Вопрос с полем ввода; null — передумал. */
  prompt: (ask: Ask) => Promise<string | null>;
  toast: (text: string, tone?: 'ok' | 'bad') => void;
};

export const DialogsContext = createContext<Dialogs>({
  confirm: async (ask) => window.confirm(typeof ask === 'string' ? ask : [ask.title, ask.text].filter(Boolean).join('\n')),
  prompt: async (ask) => window.prompt(ask.title, ask.input?.value || ''),
  toast: () => {},
});
export const useDialogs = () => useContext(DialogsContext);
