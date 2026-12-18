import ical from "node-ical";
import { google } from "googleapis";
import { getEventPrices, isPromoAvailable } from "./eventPricing.js";
import { getCalendarEventId, isCustomEvent } from "./specialEvents.js";

export async function validatePromoCode(data, { client, sheetsId, calendarUrl }) {
  const { promoCode, eventId, event, eventDate, eventTime, eventLocation } = data;
  if (
    typeof promoCode !== "string" || !promoCode.trim() || promoCode.length > 128 ||
    typeof eventId !== "string" || !eventId ||
    typeof event !== "string" || typeof eventDate !== "string" ||
    typeof eventTime !== "string" || typeof eventLocation !== "string"
  ) return null;

  if (!client || !sheetsId || !calendarUrl) {
    throw new Error("Promo code services are not configured");
  }
  const calendar = await new Promise((resolve, reject) => {
    ical.async.fromURL(calendarUrl, {}, (error, events) =>
      error ? reject(error) : resolve(events),
    );
  });
  const calendarEvent = Object.values(calendar).find((item) =>
    item.type === "VEVENT" && item.uid && getCalendarEventId(item.uid) === eventId,
  );
  if (!calendarEvent || typeof calendarEvent.summary !== "string" ||
      isCustomEvent(calendarEvent.summary) || !calendarEvent.start ||
      typeof calendarEvent.location !== "string") return null;

  const summary = calendarEvent.summary.startsWith("S:")
    ? calendarEvent.summary.substring(2).trim()
    : calendarEvent.summary;
  const date = calendarEvent.start.toLocaleDateString("bg-bg", {
    day: "2-digit", month: "2-digit", year: "numeric",
  }).replace(" г.", "");
  const time = calendarEvent.start.toLocaleTimeString("bg-BG", {
    timeStyle: "short", timeZone: "Europe/Sofia",
  });
  const prices = getEventPrices(eventDate);
  if (!prices || !isPromoAvailable(eventDate) || event !== summary || eventDate.split(",")[0].trim() !== date ||
      eventTime !== time || eventLocation !== calendarEvent.location.trim() ||
      /^https?:\/\//i.test(eventLocation)) return null;

  await client.authorize();
  const sheets = google.sheets({ version: "v4", auth: client });
  const response = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetsId,
    range: "'PromoCodes'!A2:A",
  });
  const normalized = promoCode.trim().toUpperCase();
  const found = (response.data.values || []).some((row) =>
    typeof row[0] === "string" && row[0].trim().toUpperCase() === normalized,
  );
  if (!found) return null;

  const isEarlyBird = calendarEvent.start.getTime() - Date.now() > 72 * 60 * 60 * 1000;
  const basePrice = isEarlyBird ? prices.earlyBird : prices.regular;
  const promoPrice = isEarlyBird ? 18 : 21;
  if (promoPrice > basePrice) return null;
  return {
    isEarlyBird,
    basePrice,
    promoPrice,
    eventStart: calendarEvent.start,
  };
}
