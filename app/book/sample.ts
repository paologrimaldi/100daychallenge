import { addDays } from "../days/rules.ts";
import type { Lang } from "../i18n/index.ts";
import type { Contents, Mood } from "./contents.ts";

const words = {
  en: {
    name: "Sofía", habit: "Move for 20 minutes", reason: "Because I want to climb the volcano with my daughter, and get to the top with breath left to laugh.", moment: "Before breakfast.", minimum: "10 push-ups.",
    letter: "If you are reading this, you are halfway.\nYou did not think you would get here. Look at how many mornings you have already won, and remember that nobody made you do it.",
    journal: "These ten days asked more of me than I had promised to give. It rained for three of them, and I almost stayed in bed on the second. A friend talked me into it, so I went, late and in a bad mood, and came home happy. I no longer ask myself whether I will go today. I only ask when.",
    lines: ["Legs were heavy for the first kilometer. Then the sun came over the hill.", "Short and slow, but done before breakfast.", "Went with a friend. We talked the whole way.", "Rain again. Nobody else was out there.", "The best morning so far."],
    cheers: ["Keep going, I am two days behind you.", "So proud of you!", "What a view."], signed: "I saw her go out in the rain. All of it is true.",
  },
  es: {
    name: "Sofía", habit: "Moverme 20 minutos", reason: "Porque quiero subir el volcán con mi hija y llegar arriba con aire para reírme.", moment: "Antes del desayuno.", minimum: "10 flexiones.",
    letter: "Si estás leyendo esto, vas por la mitad.\nNo creías que llegarías hasta aquí. Mira cuántas mañanas ya ganaste, y recuerda que nadie te obligó.",
    journal: "Estos diez días me pidieron más de lo que había prometido dar. Llovió en tres de ellos, y el segundo casi me quedé en la cama. Una amiga me animó a salir, así que fui, tarde y de mal humor, y volví feliz. ¿Voy hoy? Ya no me lo pregunto. ¡Solo pregunto a qué hora!",
    lines: ["Me pesaban las piernas el primer kilómetro. Entonces salió el sol.", "Corto y lento, pero hecho antes del desayuno.", "Fui con un amigo. Hablamos todo el camino.", "Otra vez lluvia. No había nadie más.", "La mejor mañana de este año."],
    cheers: ["¡Sigue! Voy dos días detrás de ti.", "¡Qué orgullo!", "Qué vista."], signed: "La vi salir bajo la lluvia. Todo es cierto.",
  },
};

/** A finished journey to try the pages with. Its photos are named by day number. */
export function sampleBook(lang: Lang): Contents {
  const w = words[lang], first = "2027-01-15", voice = "sample-recording-00000";
  const moods: (Mood | null)[] = ["steady", "strong", "hard", "hard", "steady", "strong", null, "steady", "hard", "strong"];
  return {
    name: w.name, habit: w.habit, reason: w.reason, moment: w.moment, minimum: w.minimum, letter: w.letter, letterWaits: false, first, complete: true,
    days: Array.from({ length: 100 }, (_, i) => ({
      number: i + 1, date: addDays(first, i), line: w.lines[(i + 1) % 5], photo: i % 23 === 11 ? null : String(i + 1), late: i % 31 === 6,
      cheers: i % 4 === 3 ? w.cheers.slice(0, 1 + (i % 3)).map((said, n) => ({ name: ["Ana", "Luis", "Mamá"][n], words: said, voice: i === 7 ? voice : null })) : [],
    })),
    chapters: Object.fromEntries(moods.map((mood, i) => [i + 1, { words: i === 2 ? Array(9).fill(w.journal).join("\n") : w.journal, mood, voice: i % 3 ? null : voice }])),
    earlier: [{ number: 1, first: "2027-01-01", last: "2027-01-12", days: 12, photos: ["3", "8", "13", "21", "34"], words: w.lines[3] }], earlierTries: 1, earlierDays: 12,
    witnesses: [{ name: "Ana", words: w.signed, signed: "2027-04-25" }, { name: "Luis", words: "", signed: null }],
  };
}
