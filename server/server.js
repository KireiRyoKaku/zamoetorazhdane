import express from "express";
import ical from "node-ical";
import dotenv from "dotenv";
import cors from "cors";
import { google } from "googleapis";
import nodemailer from "nodemailer";
import { createGmailTransport } from "./gmailTransport.js";
import { getEventPrices } from "./eventPricing.js";
import { validatePromoCode } from "./promoCodes.js";
import { formatEuro, getCalendarEventId, isCustomEvent, parseEventOptions } from "./specialEvents.js";
import {
  formatConfirmationPrice,
  getConfirmationEmailHTML,
  getAdminNotificationHTML,
} from "./emailTemplates/confirmationEmail.js";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Google Sheets client only if credentials are available
let client = null;
let sheetsAvailable = false;

try {
  if (process.env.PRIVATE_KEY_BASE64 && process.env.CLIENT_EMAIL) {
    const privateKey = Buffer.from(
      process.env.PRIVATE_KEY_BASE64,
      "base64",
    ).toString("utf-8");

    client = new google.auth.JWT({
      email: process.env.CLIENT_EMAIL,
      key: privateKey,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });

    sheetsAvailable = true;
    console.log("✅ Google Sheets API initialized");
  } else {
    console.warn(
      "⚠️ Google Sheets credentials not found - form submissions will be disabled",
    );
  }
} catch (error) {
  console.error("❌ Failed to initialize Google Sheets:", error.message);
}

const app = express();
if (/^[1-9]\d*$/.test(process.env.TRUST_PROXY_HOPS || "")) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
}
const port = process.env.PORT || 5174;
const host = process.env.HOST || "0.0.0.0";

// CORS configuration for production
const corsOptions = {
  origin: function (origin, callback) {
    // Allow requests with no origin (mobile apps, curl, etc.)
    if (!origin) {
      return callback(null, true);
    }

    // Development - allow localhost and local network
    if (process.env.NODE_ENV !== "production") {
      if (origin.includes("localhost") || origin.includes("127.0.0.1")) {
        return callback(null, true);
      }

      // Allow any local network IP (192.168.x.x, 10.x.x.x, 172.16-31.x.x)
      const localNetworkRegex =
        /^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?/;

      if (localNetworkRegex.test(origin)) {
        return callback(null, true);
      }
    }

    // Production - only allow specified domains
    const allowedOrigins = process.env.ALLOWED_ORIGINS
      ? process.env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim())
      : [];

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    console.warn("❌ CORS blocked origin:", origin);
    callback(new Error("Not allowed by CORS"));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  credentials: true,
  optionsSuccessStatus: 200,
};

app.use(cors(corsOptions));
app.use(express.json());

// Error handling middleware
app.use((err, req, res, next) => {
  console.error("Server error:", err.message);
  res.status(500).json({
    success: false,
    error: "Internal server error",
    message:
      process.env.NODE_ENV === "production"
        ? "Something went wrong"
        : err.message,
  });
});

// Health check endpoint
app.get("/test", (req, res) => {
  res.json({
    success: true,
    message: "Server is running",
    environment: process.env.NODE_ENV || "development",
    sheetsAvailable: sheetsAvailable,
  });
});

const getImageAttachmentUrl = (attachment) => {
  const attachments = Array.isArray(attachment) ? attachment : [attachment];

  for (const item of attachments) {
    const value = typeof item === "string" ? item : item?.val;
    const params = typeof item === "object" && item ? item.params : null;
    const mimeType = Object.entries(params || {}).find(
      ([key]) => key.toLowerCase() === "fmttype",
    )?.[1];
    const filename = Object.entries(params || {}).find(
      ([key]) => key.toLowerCase() === "filename",
    )?.[1];

    if (typeof value !== "string") {
      continue;
    }

    try {
      const url = new URL(value);
      const hasImageExtension =
        /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(url.pathname) ||
        (typeof filename === "string" &&
          /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(filename));
      const isGoogleDrive = /(^|\.)drive\.google\.com$/i.test(url.hostname);
      const driveFileId =
        url.searchParams.get("id") ||
        url.pathname.match(/\/file\/d\/([^/]+)/)?.[1];

      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        (/^image\//i.test(mimeType || "") || hasImageExtension)
      ) {
        if (isGoogleDrive && driveFileId) {
          return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFileId)}&sz=w480`;
        }

        return url.toString();
      }
    } catch {
      // Ignore malformed attachment URLs.
    }
  }

  return "";
};

/**
 * Handles GET requests to the "/events" endpoint, fetching and parsing calendar events from an ICS URL.
 *
 * @param {Object} req - The request object.
 * @param {Object} res - The response object used to send back the desired HTTP response.
 * @returns {void} Sends a JSON response containing an array of parsed calendar events or an error message.
 */
app.get("/events", async (req, res) => {
  const icsUrl = process.env.CALENDAR_ICS_URL; // Replace with your actual ICS URL
  const events = [];

  if (!icsUrl) {
    return res.status(500).json({ error: "Calendar URL not configured" });
  }

  ical.async.fromURL(icsUrl, {}, function (err, data) {
    if (err) {
      const status = err.response?.status;
      console.error(
        status === 404
          ? "Google Calendar returned HTTP 404 for the configured ICS feed."
          : `Error fetching or parsing ICS file${status ? ` (HTTP ${status})` : ""}:`,
        err.message,
      );
      if (status === 404) {
        return res.status(502).json({
          error: "Calendar feed not found",
          message:
            "Google Calendar returned HTTP 404. Verify that CALENDAR_ICS_URL is the current iCal feed URL and that the calendar is accessible.",
        });
      }
      return res
        .status(502)
        .json({ error: "Error fetching or parsing calendar data" });
    }

    for (let k in data) {
      if (Object.prototype.hasOwnProperty.call(data, k)) {
        const ev = data[k];
        if (ev.type == "VEVENT") {
          const location = ev.location?.trim();
          if (
            !location ||
            /локацията за тази среща все още избира|проверете по-късно пак/i.test(
              location,
            )
          ) {
            continue;
          }

          let summary = ev.summary;
          let type = "Regular";
          const customEvent = isCustomEvent(summary);
          if (customEvent) {
            summary = summary.replace("S!", "").trim();
            type = "CustomOptions";
          }
          if (!customEvent && summary.startsWith("S:")) {
            summary = summary.substring(2).trim(); // Remove "S:" and trim any leading whitespace
            type = "Special";
          }
          if (!customEvent && summary.toLowerCase().startsWith("майчински кръг")) {
            type = "2";
          }
          if (!customEvent && summary.toLowerCase().startsWith("време за мама")) {
            type = "1";
          }

          // Create custom ID (cID)
          const cID = getCalendarEventId(ev.uid);

          events.push({
            summary: summary,
            dateOfEvent: (() => {
              const date = ev.start
                .toLocaleDateString("bg-bg", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  weekday: "long",
                })
                .replace(" г.", "");
              const [weekday, fullDate] = date.split(", ");
              return `${fullDate}, ${weekday}`;
            })(),
            dayOfEvent: ev.start.getDate(),
            description:
              ev.description?.trim() ||
              "Описанието за тази среща, все още се пише. Проверете по-късно пак!",
            ID: ev.uid,
            location: location,
            timeStart: ev.start.toLocaleTimeString("bg-BG", {
              timeStyle: "short",
              timeZone: "Europe/Sofia",
            }),
            dateOfEventLocaleString: ev.start.toDateString(),
            timeEnd: ev.end.toLocaleTimeString("bg-BG", {
              timeStyle: "short",
              timeZone: "Europe/Sofia",
            }),
            type: type,
            cID: cID,
            options: customEvent ? parseEventOptions(ev.description) : [],
            attachmentUrl: getImageAttachmentUrl(ev.attach),
          });
        }
      }
    }
    // Sort events by date
    events.sort((a, b) => new Date(a.timeStart) - new Date(b.timeStart));

    // Set the content type to "application/json"
    res.setHeader("Content-Type", "application/json");
    res.json(events);
  });
});

const SPOTIFY_PODCAST_URL =
  "https://open.spotify.com/show/1RFiM8DDswRJohQiczd4R7";
const PODCAST_CACHE_TTL_MS = 10 * 60 * 1000;
let podcastEpisodesCache = null;
let podcastEpisodesCacheExpiresAt = 0;
let podcastEpisodesRequest = null;

const decodeHtmlEntities = (value) =>
  value
    .replace(/&#(\d+);/g, (_, code) =>
      String.fromCodePoint(Number.parseInt(code, 10)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const extractHtmlText = (html) =>
  decodeHtmlEntities(
    html
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );

const getHtmlAttribute = (html, tagName, attributeName) => {
  const tag = html.match(new RegExp(`<${tagName}\\b[^>]*>`, "i"))?.[0];
  if (!tag) return "";
  const escapedName = attributeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const value = tag.match(
    new RegExp(`\\b${escapedName}=["']([^"']*)["']`, "i"),
  )?.[1];
  return value ? decodeHtmlEntities(value) : "";
};

const parseSpotifyEpisodes = (html) => {
  const episodeMarkers = [
    ...html.matchAll(/data-testid=["']episode-\d+["']/g),
  ].slice(0, 3);

  const episodes = episodeMarkers.flatMap((marker, index) => {
    const start = marker.index;
    const end = episodeMarkers[index + 1]?.index ?? html.length;
    const card = html.slice(start, end);
    const episodeId = card.match(
      /<a\b[^>]*href=["']\/episode\/([A-Za-z0-9]+)["']/i,
    )?.[1];
    const title = getHtmlAttribute(card, "img", "alt");
    const imageUrl = getHtmlAttribute(card, "img", "src");
    const paragraphs = [
      ...card.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi),
    ].map((match) => extractHtmlText(match[1]));
    const durationIndex = paragraphs.findIndex((text) =>
      /^(?:(?:\d+)\s*hr\s*)?\d+\s*min$/i.test(text),
    );
    const duration =
      durationIndex >= 0 ? paragraphs[durationIndex] : "";
    const description =
      paragraphs.find(
        (text, paragraphIndex) =>
          paragraphIndex !== durationIndex && text.length > 0,
      ) || "";
    const publishedAt =
      paragraphs.find(
        (text, paragraphIndex) =>
          paragraphIndex !== durationIndex && text !== description,
      ) || "";

    if (!episodeId || !title) return [];

    return [
      {
        id: episodeId,
        title,
        description,
        publishedAt,
        duration,
        imageUrl: imageUrl.startsWith("https://i.scdn.co/image/")
          ? imageUrl
          : "",
        url: `https://open.spotify.com/episode/${episodeId}`,
      },
    ];
  });

  if (episodes.length === 0) {
    throw new Error("Spotify episode data was not found on the show page");
  }

  return episodes;
};

const fetchSpotifyEpisodes = async () => {
  const response = await fetch(SPOTIFY_PODCAST_URL, {
    headers: {
      Accept: "text/html",
      "User-Agent": "Mozilla/5.0 (compatible; ZamoetorazhdanePodcastFeed/1.0)",
    },
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`Spotify returned HTTP ${response.status}`);
  }

  const html = await response.text();
  if (html.length > 5_000_000) {
    throw new Error("Spotify show page exceeded the expected size");
  }

  return parseSpotifyEpisodes(html);
};

app.get("/podcast-episodes", async (req, res) => {
  if (podcastEpisodesCache && Date.now() < podcastEpisodesCacheExpiresAt) {
    return res.json({ episodes: podcastEpisodesCache });
  }

  try {
    if (!podcastEpisodesRequest) {
      podcastEpisodesRequest = fetchSpotifyEpisodes()
        .then((episodes) => {
          podcastEpisodesCache = episodes;
          podcastEpisodesCacheExpiresAt = Date.now() + PODCAST_CACHE_TTL_MS;
          return episodes;
        })
        .finally(() => {
          podcastEpisodesRequest = null;
        });
    }

    const episodes = await podcastEpisodesRequest;
    return res.json({ episodes });
  } catch (error) {
    console.error("Failed to fetch Spotify podcast episodes:", error.message);
    return res.status(502).json({
      error: "Podcast episodes are temporarily unavailable",
    });
  }
});

// Email transporter setup
let transporter = null;
let emailAvailable = false;

try {
  if (process.env.EMAIL_PROVIDER === "gmail") {
    const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, SENDER_EMAIL } = process.env;
    if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN || !SENDER_EMAIL) {
      throw new Error("Gmail API credentials or SENDER_EMAIL are missing");
    }
    const auth = new google.auth.OAuth2(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET);
    auth.setCredentials({ refresh_token: GMAIL_REFRESH_TOKEN });
    transporter = createGmailTransport(google.gmail({ version: "v1", auth }));
    emailAvailable = true;
    console.log("✅ Gmail API email service initialized");
  } else if (process.env.EMAIL_PROVIDER && process.env.EMAIL_PROVIDER !== "smtp") {
    throw new Error("Unsupported EMAIL_PROVIDER");
  } else if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT) || 587,
      secure: false, // Use `true` for port 465, `false` for all other ports
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 20000,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
      tls: {
        rejectUnauthorized: false,
      },
    });

    emailAvailable = true;
    console.log("✅ Email service initialized");
  } else {
    console.warn(
      "⚠️ Email credentials not found - email notifications will be disabled",
    );
  }
} catch (error) {
  console.error("❌ Failed to initialize email service:", error.message);
}

// Mentoring contact form endpoint
app.post("/mentoring-contact", async (req, res) => {
  const { name, email, message } = req.body;

  if (!name || !email || !message) {
    return res.status(400).json({
      success: false,
      message: "Името, имейлът и съобщението са задължителни.",
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({
      success: false,
      message: "Моля, въведи валиден имейл адрес.",
    });
  }

  if (!emailAvailable || !transporter) {
    console.error("Mentoring contact form unavailable: email service is not configured");
    return res.status(503).json({
      success: false,
      message: "Услугата за изпращане на имейли временно не е налична.",
    });
  }

  try {
    await transporter.sendMail({
      from: process.env.SENDER_EMAIL,
      to: process.env.ADMIN_EMAIL,
      replyTo: email,
      subject: `Ново съобщение за менторската програма от ${name}`,
      text: `Име: ${name}\nИмейл: ${email}\n\nСъобщение:\n${message}`,
    });

    res.json({
      success: true,
      message: "Съобщението беше изпратено успешно.",
    });
  } catch (error) {
    console.error("Mentoring contact email error:", error.message);
    res.status(500).json({
      success: false,
      message: "Съобщението не беше изпратено. Моля, опитай отново.",
    });
  }
});

app.post("/anelia-contact", async (req, res) => {
  const { name, email, message, service } = req.body;
  const services = [
    "Единична консултация",
    "Пакет: Фокус върху режима (1 седмица)",
    "Пакет: Режима и начина на заспиване (2 седмици)",
    "Пълен пакет (4 седмици)",
    "Пакет 'Добре дошло, бебе!'",
  ];

  if (
    typeof name !== "string" || !name.trim() ||
    typeof email !== "string" || !email.trim() ||
    typeof message !== "string" || !message.trim() ||
    !services.includes(service)
  ) {
    return res.status(400).json({
      success: false,
      message: "Моля, попълни всички полета и избери валидна услуга.",
    });
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({
      success: false,
      message: "Моля, въведи валиден имейл адрес.",
    });
  }

  if (!emailAvailable || !transporter) {
    console.error("Anelia contact form unavailable: email service is not configured");
    return res.status(503).json({
      success: false,
      message: "Услугата за изпращане на имейли временно не е налична.",
    });
  }

  try {
    await transporter.sendMail({
      from: process.env.SENDER_EMAIL,
      to: process.env.ANELIA_CONTACT_EMAIL || "sunzatebe@gmail.com",
      replyTo: email.trim(),
      subject: "Нова заявка за консултация по детски сън",
      text: `Услуга: ${service}\nИме: ${name.trim()}\nИмейл: ${email.trim()}\n\nСъобщение:\n${message.trim()}`,
    });
    return res.json({ success: true, message: "Съобщението беше изпратено успешно." });
  } catch (error) {
    console.error("Anelia contact email error:", error.message);
    return res.status(500).json({
      success: false,
      message: "Съобщението не беше изпратено. Моля, опитай отново.",
    });
  }
});

const promoAttempts = new Map();
const limitPromoAttempts = (req, res, next) => {
  const now = Date.now();
  for (const [address, entry] of promoAttempts) {
    if (entry.resetAt <= now) promoAttempts.delete(address);
  }
  const key = req.ip;
  let entry = promoAttempts.get(key);
  if (!entry) {
    if (promoAttempts.size >= 10000) {
      return res.status(429).json({ success: false, message: "Твърде много опити. Моля, опитай по-късно." });
    }
    entry = { count: 0, resetAt: now + 15 * 60 * 1000 };
    promoAttempts.set(key, entry);
  }
  if (++entry.count > 20) {
    return res.status(429).json({ success: false, message: "Твърде много опити. Моля, опитай по-късно." });
  }
  next();
};

const checkPromoCode = (data) => validatePromoCode(data, {
  client: sheetsAvailable ? client : null,
  sheetsId: process.env.SHEETS_ID,
  calendarUrl: process.env.CALENDAR_ICS_URL,
});

app.post("/validate-promo", limitPromoAttempts, async (req, res) => {
  try {
    const promo = await checkPromoCode(req.body);
    if (!promo) {
      return res.status(400).json({ success: false, message: "Промо кодът е невалиден или не важи за това събитие." });
    }
    return res.json({
      success: true,
      isEarlyBird: promo.isEarlyBird,
      basePrice: promo.basePrice,
      promoPrice: promo.promoPrice,
    });
  } catch (error) {
    console.error("Promo code validation unavailable:", error.message);
    return res.status(503).json({ success: false, message: "Проверката на промо кодове временно не е достъпна. Моля, опитай отново." });
  }
});

// Form submission endpoint
app.post("/submit-form", async (req, res) => {
  try {
    console.log("📝 Form submission received");

    const formData = req.body;
    const { email, name, event, eventDate } = formData;

    // Validate required fields
    if (!email || !name || !event || !eventDate) {
      return res.status(400).json({
        success: false,
        error: "missing_fields",
        message: "Required fields are missing",
      });
    }

    const prices = getEventPrices(eventDate);
    if (!prices) {
      return res.status(400).json({
        success: false,
        message: "Невалидна дата на събитието. Моля, избери събитието отново.",
      });
    }

    // Calculate pricing (needed for both sheets and email)
    const participantCount = formData.participantCount || 1;
    let promo = null;
    if (formData.promoCode !== undefined) {
      if (!Number.isInteger(participantCount) || participantCount < 1 || participantCount > 5 || formData.specialEventId) {
        return res.status(400).json({ success: false, message: "Промо кодът не важи за това записване." });
      }
      let limited = false;
      limitPromoAttempts(req, res, () => { limited = true; });
      if (!limited) return;
      try {
        promo = await checkPromoCode(formData);
      } catch (error) {
        console.error("Promo code validation unavailable:", error.message);
        return res.status(503).json({ success: false, message: "Проверката на промо кодове временно не е достъпна. Моля, опитай отново." });
      }
      if (!promo || promo.isEarlyBird !== formData.promoIsEarlyBird) {
        return res.status(400).json({ success: false, message: "Промо кодът или цената са променени. Моля, провери кода отново." });
      }
    }
    let selectedOptions = null;
    if (formData.specialEventId) {
      if (!Number.isInteger(participantCount) || participantCount < 1 || participantCount > 5 ||
          !Array.isArray(formData.selectedOptionIds) || formData.selectedOptionIds.length !== participantCount ||
          !Array.isArray(formData.selectedOptions) || formData.selectedOptions.length !== participantCount) {
        return res.status(400).json({ success: false, message: "Моля, избери вариант за всеки участник." });
      }
      if (!process.env.CALENDAR_ICS_URL) {
        return res.status(503).json({ success: false, message: "Календарът временно не е достъпен." });
      }
      let calendar;
      try {
        calendar = await new Promise((resolve, reject) => {
          ical.async.fromURL(process.env.CALENDAR_ICS_URL, {}, (error, data) =>
            error ? reject(error) : resolve(data),
          );
        });
      } catch (error) {
        console.error("Error verifying special event:", error.message);
        return res.status(503).json({ success: false, message: "Не успяхме да проверим вариантите на събитието. Опитай отново." });
      }
      const calendarEvent = Object.values(calendar).find((item) =>
        item.type === "VEVENT" && item.uid && getCalendarEventId(item.uid) === formData.specialEventId && isCustomEvent(item.summary),
      );
      const options = calendarEvent ? parseEventOptions(calendarEvent.description) : [];
      selectedOptions = formData.selectedOptionIds.map((id) => options.find((option) => option.id === id));
      const eventDateFromCalendar = calendarEvent?.start.toLocaleDateString("bg-bg", {
        day: "2-digit", month: "2-digit", year: "numeric",
      }).replace(" г.", "");
      const eventTimeFromCalendar = calendarEvent?.start.toLocaleTimeString("bg-BG", {
        timeStyle: "short", timeZone: "Europe/Sofia",
      });
      if (!options.length ||
        calendarEvent.summary.replace("S!", "").trim() !== event ||
        eventDate.split(",")[0].trim() !== eventDateFromCalendar ||
        formData.eventTime !== eventTimeFromCalendar ||
        formData.eventLocation !== calendarEvent.location?.trim() ||
        selectedOptions.some((option, index) =>
        !option || option.name !== formData.selectedOptions[index]?.name ||
        option.priceCents !== formData.selectedOptions[index]?.priceCents
      )) {
        return res.status(400).json({ success: false, message: "Вариантите на събитието са променени или невалидни. Моля, презареди страницата." });
      }
    }

    // Parse event date to calculate hours until event - handle Bulgarian format
    let eventDateTime;
    try {
      // Handle Bulgarian date format like "12.05.2025, понеделник"
      const dateOnly = formData.eventDate.split(",")[0].trim(); // Extract "12.05.2025"
      const [day, month, year] = dateOnly.split(".");
      const [hours, minutes] = (formData.eventTime || "18:00").split(":");
      eventDateTime = new Date(year, month - 1, day, hours, minutes);
    } catch (error) {
      console.error("Date parsing error:", error);
      eventDateTime = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // Default to 7 days from now
    }

    if (promo) eventDateTime = promo.eventStart;
    const now = new Date();
    const hoursUntilEvent = (eventDateTime - now) / (1000 * 60 * 60);

    const isEarlyBird = promo ? promo.isEarlyBird : hoursUntilEvent > 72;
    const basePrice = isEarlyBird ? prices.earlyBird : prices.regular;
    const promoPrice = promo ? promo.promoPrice : null;
    let finalPriceForSheets;

    // Calculate payment deadline (72 hours before event) and late fees
    const paymentDeadline = new Date(eventDateTime - 72 * 60 * 60 * 1000);
    const isCurrentlyEarlyBird = isEarlyBird;

    let paymentDeadlineMessage = null;
    let lateFeeAmount = null;

    if (isCurrentlyEarlyBird && !selectedOptions) {
      lateFeeAmount = formatConfirmationPrice(prices.regular, participantCount, false, promo ? 21 : null);

      paymentDeadlineMessage = paymentDeadline.toLocaleDateString("bg-BG", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    }

    const priceLabel = isEarlyBird ? "EARLY BIRD" : "LAST MINUTE";
    finalPriceForSheets = `${priceLabel}: ${basePrice * participantCount} € (${basePrice} € x ${participantCount} участника)`;
    if (promo) {
      finalPriceForSheets = `${priceLabel}: ${promoPrice + basePrice * (participantCount - 1)} € (промо: ${promoPrice} € за първия участник; ${basePrice} € x ${participantCount - 1})`;
    }
    const optionDetails = selectedOptions?.map((option, index) =>
      `Участник ${index + 1}: ${option.name} (${formatEuro(option.priceCents)})`,
    );
    if (selectedOptions) {
      const totalCents = selectedOptions.reduce((sum, option) => sum + option.priceCents, 0);
      finalPriceForSheets = `${formatEuro(totalCents)} — ${optionDetails.join("; ")}`;
    }

    // Check if Google Sheets is available for saving
    // Combine all participant names into one string for the name field
    const allParticipantNames = formData.participantNames
      ? formData.participantNames.filter((name) => name.trim()).join(", ")
      : formData.name || "";

    if (sheetsAvailable && client && process.env.SHEETS_ID) {
      try {
        await client.authorize();
        const gsapi = google.sheets({ version: "v4", auth: client });

        const opt = {
          spreadsheetId: process.env.SHEETS_ID,
          range: "A:Z", // Use range without sheet name to append to the first sheet
          valueInputOption: "USER_ENTERED",
          resource: {
            values: [
              [
                allParticipantNames || formData.name || "", // Column A: All participant names
                formData.event || "", // Column B: Event
                formData.eventDate || "", // Column C: Event Date
                formData.email || "", // Column D: Email
                formData.participantCount || 1, // Column E: Number of participants
                formData.phone || "", // Column F: Phone
                formData.source || "", // Column G: Source (moved from J to G)
                new Date().toISOString(), // Column H: Timestamp (moved from K to H)
                formData.eventTime || "", // Column I: Event Time (moved from L to I)
                "", // Column J: Reserved
                finalPriceForSheets || "", // Column K: Final price to be paid
              ],
            ],
          },
        };

        await gsapi.spreadsheets.values.append(opt);
        console.log("✅ Data saved to Google Sheets");
      } catch (sheetError) {
        console.error("❌ Google Sheets error:", sheetError.message);
        return res.status(503).json({
          success: false,
          message: "Не успяхме да потвърдим записването. Моля, свържи се с нас, преди да опиташ отново.",
        });
      }
    } else {
      console.error("❌ Google Sheets not configured - registration not saved");
      return res.status(503).json({
        success: false,
        message: "Записването временно не е достъпно. Моля, свържи се с нас.",
      });
    }

    // Send confirmation emails if email service is available
    let emailSent = false;
    if (emailAvailable && transporter) {
      try {
        // Use the variables we already calculated above
        const emailData = {
          name: formData.name, // Always use the name of the person who filled out the form
          event: formData.event,
          eventDate: formData.eventDate,
          eventTime: formData.eventTime,
          eventLocation: formData.eventLocation,
          phone: formData.phone,
          source: formData.source,
          finalPrice: selectedOptions ? formatEuro(selectedOptions.reduce((sum, option) => sum + option.priceCents, 0)) : formatConfirmationPrice(basePrice, participantCount, isEarlyBird, promoPrice),
          optionDetails,
          participantCount: participantCount,
          participantNames: formData.participantNames || [formData.name],
          paymentDeadline: paymentDeadlineMessage,
          lateFee: lateFeeAmount,
        };

        // Send confirmation email to user
        const userMailOptions = {
          from: process.env.SENDER_EMAIL,
          to: email,
          replyTo: process.env.REPLY_TO,
          subject: `Успешна регистрация: "${event}" на ${eventDate}, ${formData.eventTime}`,
          html: getConfirmationEmailHTML(emailData),
          attachments: [
            {
              filename: "logo.png",
              path: path.join(__dirname, "logo-symbol-white.png"),
              cid: "unique-logo-id",
            },
            {
              filename: "pregurnata.png",
              path: path.join(__dirname, "pregurnata-magnolia-white.png"),
              cid: "brand-name-id",
            },
          ],
        };

        // Send notification email to admin
        const adminEmailData = {
          name: formData.name,
          email: email,
          event: event,
          eventDate: eventDate,
          eventTime: formData.eventTime,
          eventLocation: formData.eventLocation,
          phone: formData.phone,
          source: formData.source,
          finalPrice: finalPriceForSheets,
          optionDetails,
          participantCount: participantCount,
          participantNames: formData.participantNames,
        };

        const adminMailOptions = {
          from: process.env.SENDER_EMAIL,
          to: process.env.ADMIN_EMAIL,
          subject: `🎉 Нова регистрация: "${event}" - ${participantCount} участници`,
          html: getAdminNotificationHTML(adminEmailData),
        };

        await transporter.sendMail(userMailOptions);
        await transporter.sendMail(adminMailOptions);
        emailSent = true;
        console.log("✅ Confirmation emails sent");
      } catch (emailError) {
        console.error("❌ Email error:", emailError.message);
      }
    } else {
      console.warn(
        "⚠️ Email service not available - skipping email notifications",
      );
    }

    res.json({
      success: true,
      message: "Form submitted successfully",
      emailSent,
      services: {
        sheets: sheetsAvailable,
        email: emailAvailable,
      },
    });
  } catch (error) {
    console.error("❌ Error processing form submission:", error);
    res.status(500).json({
      success: false,
      error: "server_error",
      message: "Internal server error",
    });
  }
});

export { app };

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  app.listen(port, host, () => {
    console.log(`🚀 Server running on ${host}:${port}`);
    console.log(`📍 Environment: ${process.env.NODE_ENV || "development"}`);
    console.log(`🔗 Local: http://localhost:${port}`);

    if (process.env.NODE_ENV !== "production") {
      console.log(`🌐 Network: http://${host}:${port}`);
    }

    console.log(`� Services available:`);
    console.log(`  - Google Sheets: ${sheetsAvailable ? "✅" : "❌"}`);
    console.log(`  - Email: ${emailAvailable ? "✅" : "❌"}`);
  });
}
