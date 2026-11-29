const cityMarker =
  /(?<![\p{L}\p{N}_@])@(sofia|plovdiv|софия|пловдив)(?![\p{L}\p{N}_])/giu;

export const getEventDisplayName = (summary) => {
  if (typeof summary !== "string") return summary;

  const withoutMarker = summary.replace(cityMarker, "");
  return withoutMarker === summary
    ? summary
    : withoutMarker.replace(/[ \t]{2,}/g, " ").trim();
};

export const getEventCity = (summary, location) => {
  const marker = typeof summary === "string" ? summary.match(cityMarker) : null;
  if (marker) {
    const city = marker[0].slice(1).toLowerCase();
    return city === "софия" ? "sofia" : city === "пловдив" ? "plovdiv" : city;
  }

  if (typeof location !== "string" || /^https?:\/\/.+/i.test(location)) {
    return null;
  }

  const words = location.toLowerCase().split(/[^a-zа-я]+/);
  if (words.includes("софия") || words.includes("sofia")) {
    return "sofia";
  }
  if (words.includes("пловдив") || words.includes("plovdiv")) {
    return "plovdiv";
  }

  return null;
};
