function getEventYear(eventDate) {
  if (typeof eventDate !== "string") return null;
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,\s*.*)?$/.exec(eventDate.trim());
  if (!match) return null;

  const [, day, month, year] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() !== Number(month) - 1 ||
    parsed.getUTCDate() !== Number(day)
  ) return null;

  return Number(year);
}

export function isPromoAvailable(eventDate) {
  const year = getEventYear(eventDate);
  return year !== null && year >= 2027;
}

export function getEventPrices(eventDate) {
  const year = getEventYear(eventDate);
  if (year === null) return null;
  return year >= 2027
    ? { earlyBird: 20, regular: 25 }
    : { earlyBird: 18, regular: 21 };
}
