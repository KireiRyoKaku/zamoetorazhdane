export const isCustomEvent = (summary) =>
  typeof summary === "string" && summary.includes("S!");

export const getCalendarEventId = (uid) => {
  const originalId = uid.split("@")[0];
  const midpoint = Math.floor(originalId.length / 2);
  return originalId.substring(midpoint) + originalId.substring(0, midpoint);
};

export const parseEventOptions = (description = "") => {
  if (typeof description !== "string") return [];
  const markers = description.match(/\(\s*\d+\s*!/g) || [];
  const pattern = /\(\s*(\d+)\s*!\s*([^()]+?),\s*(\d+(?:[.,]\d{1,2})?)\s*€\s*\)/g;
  const options = [];
  const ids = new Set();
  for (const match of description.matchAll(pattern)) {
    const id = match[1];
    const name = match[2].trim();
    const priceCents = Math.round(Number(match[3].replace(",", ".")) * 100);
    if (!name || ids.has(id) || !Number.isSafeInteger(priceCents) || priceCents > 100000000) {
      return [];
    }
    ids.add(id);
    options.push({ id, name, priceCents });
  }
  return options.length === markers.length ? options : [];
};

export const formatEuro = (cents) =>
  new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 2 }).format(cents / 100) + " €";
