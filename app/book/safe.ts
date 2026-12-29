const MARKS: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Everything people wrote goes through here before it becomes part of a page. */
export const esc = (words: string) => words.replace(/[&<>"']/g, (c) => MARKS[c]);
