import { bookEn, type BookWords } from "./book.en.ts";
import { bookEs } from "./book.es.ts";
import { useWords, type Lang } from "./index.ts";

export const bookWords: Record<Lang, BookWords> = { en: bookEn, es: bookEs };
export const useBookWords = () => bookWords[useWords().lang];
