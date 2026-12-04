/**
 * Dates en heure de Paris, quel que soit le fuseau du serveur (le conteneur tourne en UTC).
 *
 * - Un champ `datetime-local` (« 2026-07-01T10:00 ») n'a pas de fuseau : on l'interprète
 *   toujours comme une heure de Paris, et on le pré-remplit avec l'heure de Paris.
 * - Les dates affichées le sont en heure de Paris.
 * - Un champ `date` seul (`recurrenceEnd`) est stocké à minuit UTC et affiché tel quel.
 */

export const TIME_ZONE = 'Europe/Paris';

export type Parts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

/** Composantes « murales » d'un instant dans le fuseau donné. */
export function partsIn(date: Date, timeZone = TIME_ZONE): Parts {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, Number(p.value)]),
  );
  return values as Parts;
}

/**
 * Instant UTC correspondant à une heure « murale » dans le fuseau donné.
 * Heure inexistante (passage à l'heure d'été, 2 h → 3 h) : décalée d'une heure plus tard.
 * Heure ambiguë (passage à l'heure d'hiver, 2 h – 3 h deux fois) : la seconde.
 */
export function fromWallClock(p: Parts, ms = 0, timeZone = TIME_ZONE) {
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, ms);
  let guess = asUtc;
  // Deux itérations suffisent pour converger sur le décalage, y compris aux changements d'heure.
  for (let i = 0; i < 2; i++) {
    const seen = partsIn(new Date(guess), timeZone);
    const seenAsUtc = Date.UTC(
      seen.year,
      seen.month - 1,
      seen.day,
      seen.hour,
      seen.minute,
      seen.second,
      ms,
    );
    guess += asUtc - seenAsUtc;
  }
  return new Date(guess);
}

export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const DATE_TIME_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/** Valeur d'un champ `datetime-local`, lue en heure de Paris. Null si vide ou invalide. */
export function parseDateTimeInput(value: string | null | undefined) {
  const match = value ? DATE_TIME_INPUT.exec(value) : null;
  if (!match) return null;
  const [year, month, day, hour, minute, second = 0] = match.slice(1).map((v) => Number(v ?? 0));
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  return fromWallClock({ year, month, day, hour, minute, second });
}

const DATE_INPUT = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Valeur d'un champ `date` (« 2026-12-31 »), stockée à minuit UTC. Null si vide ou invalide. */
export function parseDateInput(value: string | null | undefined) {
  const match = value ? DATE_INPUT.exec(value) : null;
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return new Date(Date.UTC(year, month - 1, day));
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Valeur d'un champ `datetime-local` pour un instant, en heure de Paris. */
export function toDateTimeInput(date: Date | null | undefined) {
  if (!date) return '';
  const p = partsIn(date);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** « 01/07/2026 10:00 », ou « mercredi 1 juillet 2026 à 10:00 » en version longue. */
export function formatDateTime(date: Date, style: 'short' | 'long' = 'short') {
  return date.toLocaleString('fr-FR', {
    timeZone: TIME_ZONE,
    dateStyle: style === 'long' ? 'full' : 'short',
    timeStyle: 'short',
  });
}

/** Jour d'un instant, en heure de Paris : « 01/07/2026 ». */
export function formatDate(date: Date) {
  return date.toLocaleDateString('fr-FR', { timeZone: TIME_ZONE });
}

/** Jour saisi dans un champ `date` (stocké à minuit UTC) : « 01/07/2026 ». */
export function formatCalendarDate(date: Date) {
  return date.toLocaleDateString('fr-FR', { timeZone: 'UTC' });
}

/**
 * Date courte pour une carte : « mer. 9 déc. à 18:00 », avec l'année si ce n'est pas
 * l'année en cours (à Paris).
 */
export function formatCardDateTime(date: Date, now = new Date()) {
  const sameYear = partsIn(date).year === partsIn(now).year;
  const day = date.toLocaleDateString('fr-FR', {
    timeZone: TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
  const time = date.toLocaleTimeString('fr-FR', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${day} à ${time}`;
}
