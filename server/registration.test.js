import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { google } from "googleapis";
import ical from "node-ical";
import {
  formatConfirmationPrice,
  getConfirmationEmailHTML,
  getAdminNotificationHTML,
} from "./emailTemplates/confirmationEmail.js";

process.env.CLIENT_EMAIL = "service@example.test";
process.env.PRIVATE_KEY_BASE64 = Buffer.from("test-key").toString("base64");
process.env.SHEETS_ID = "test-sheet";
process.env.EMAIL_PROVIDER = "gmail";
process.env.GMAIL_CLIENT_ID = "test-client";
process.env.GMAIL_CLIENT_SECRET = "test-secret";
process.env.GMAIL_REFRESH_TOKEN = "test-refresh-token";
process.env.SENDER_EMAIL = "sender@example.test";
process.env.ADMIN_EMAIL = "admin@example.test";
process.env.REPLY_TO = "sender@example.test";

let sheetsError;
let mailError;
let jwtOptions;
const sentMessages = [];
const savedRows = [];

google.auth.JWT = class {
  constructor(options) {
    jwtOptions = options;
  }
  async authorize() {}
};
google.auth.OAuth2 = class {
  setCredentials() {}
};
google.sheets = () => ({
  spreadsheets: {
    values: {
      async append(options) {
        if (sheetsError) throw new Error("Sheets unavailable");
        savedRows.push(options.resource.values[0]);
      },
    },
  },
});
google.gmail = () => ({
  users: {
    messages: {
      async send(options, requestOptions) {
        if (mailError) throw new Error("Gmail unavailable");
        sentMessages.push({ options, requestOptions });
        return { data: { id: "test-message" } };
      },
    },
  },
});

const { app } = await import("./server.js");
let server;
let url;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  url = `http://127.0.0.1:${server.address().port}/submit-form`;
});

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
});

const submit = (overrides = {}) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Test User",
      email: "participant@example.test",
      event: "Test event",
      eventDate: "28.11.2026",
      eventTime: "11:30",
      participantCount: 1,
      participantNames: ["Test User"],
      ...overrides,
    }),
  });

test("confirmation email includes the updated bank details and event date", () => {
  const data = {
    name: "Test User",
    event: "Test event",
    eventDate: "28.11.2026, събота",
    eventTime: "11:30",
    eventLocation: "Sofia",
    phone: "123",
    finalPrice: formatConfirmationPrice(18, 1, true),
    participantCount: 1,
    participantNames: ["Test User"],
  };
  const html = getConfirmationEmailHTML(data);

  assert.match(html, /IBAN:<\/strong> BG66UNCR70001526933500/);
  assert.match(html, /src="cid:brand-name-id" alt="Прегърната"/);
  assert.match(html, /Получател:<\/strong> Прегърната ООД/);
  assert.match(html, /Основание:<\/strong> Събитие на 28\.11\.2026<\/p>/);
  assert.match(html, /Сума:<\/strong> 18 € \(🕊️ EARLY BIRD\)/);
  assert.doesNotMatch(html, /BG42STSA93000018035708|Катя Ушева/);
  assert.match(
    getConfirmationEmailHTML({ ...data, eventDate: "28.11.2026" }),
    /Основание:<\/strong> Събитие на 28\.11\.2026<\/p>/,
  );
});

test("confirmation prices put the total before the tier and preserve multi-person pricing", () => {
  assert.equal(formatConfirmationPrice(18, 1, true), "18 € (🕊️ EARLY BIRD)");
  assert.equal(formatConfirmationPrice(21, 1, false), "21 € (⏰ LAST MINUTE)");
  assert.equal(
    formatConfirmationPrice(18, 2, true),
    "36 € (🕊️ EARLY BIRD) (18 € x 2 участника)",
  );
  assert.equal(
    formatConfirmationPrice(21, 2, false),
    "42 € (⏰ LAST MINUTE) (21 € x 2 участника)",
  );
});

test("saves registration and sends both MIME emails through Gmail", async () => {
  const response = await submit();
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.emailSent, true);
  assert.equal(jwtOptions.email, "service@example.test");
  assert.equal(jwtOptions.key, "test-key");
  assert.deepEqual(jwtOptions.scopes, ["https://www.googleapis.com/auth/spreadsheets"]);
  assert.equal(savedRows.length, 1);
  assert.equal(sentMessages.length, 2);
  assert.equal(sentMessages[0].options.userId, "me");
  assert.equal(sentMessages[0].requestOptions.retry, false);
  const mime = Buffer.from(sentMessages[0].options.requestBody.raw, "base64url").toString();
  assert.match(mime, /To: participant@example\.test/);
  assert.match(mime, /Content-ID: <unique-logo-id>/);
  assert.match(mime, /Content-ID: <brand-name-id>/);
});

test("reports a failed Sheets save without sending emails", async () => {
  sheetsError = true;
  const response = await submit();
  assert.equal(response.status, 503);
  assert.equal((await response.json()).success, false);
  assert.equal(sentMessages.length, 2);
  sheetsError = false;
});

test("reports email failure after saving without presenting it as email success", async () => {
  mailError = true;
  const response = await submit();
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  assert.equal(result.emailSent, false);
  assert.equal(savedRows.length, 2);
  mailError = false;
});

test("custom options are listed and priced per participant using the calendar", async () => {
  process.env.CALENDAR_ICS_URL = "https://calendar.example.test/feed";
  const originalFromURL = ical.async.fromURL;
  const event = {
    type: "VEVENT",
    uid: "abcd@example.test",
    summary: "S! Custom event",
    description: "Choose: (1!First option, 25€), (2!Second option, 20,50€)",
    location: "Sofia",
    start: new Date("2027-01-20T10:00:00Z"),
    end: new Date("2027-01-20T12:00:00Z"),
  };
  ical.async.fromURL = (_url, _options, callback) => callback(null, { event });
  try {
    const response = await fetch(url.replace("/submit-form", "/events"));
    const [listedEvent] = await response.json();
    assert.equal(listedEvent.summary, "Custom event");
    assert.equal(listedEvent.type, "CustomOptions");
    assert.deepEqual(listedEvent.options, [
      { id: "1", name: "First option", priceCents: 2500 },
      { id: "2", name: "Second option", priceCents: 2050 },
    ]);

    const beforeRows = savedRows.length;
    const beforeMessages = sentMessages.length;
    const registration = {
      specialEventId: listedEvent.cID,
      selectedOptionIds: ["1", "2"],
      selectedOptions: listedEvent.options,
      event: listedEvent.summary,
      eventDate: listedEvent.dateOfEvent,
      eventTime: listedEvent.timeStart,
      eventLocation: listedEvent.location,
      participantCount: 2,
      participantNames: ["Test User", "Other User"],
      price: 1,
    };
    const result = await submit(registration);
    assert.equal(result.status, 200);
    assert.match(savedRows.at(-1)[10], /45,5 €.*First option.*Second option/);
    assert.equal(sentMessages.length, beforeMessages + 2);

    for (const invalid of [
      { selectedOptionIds: ["1"] },
      { selectedOptionIds: ["1", "missing"] },
      { specialEventId: "unknown" },
      { event: "Other event" },
      { selectedOptions: [{ ...listedEvent.options[0], priceCents: 1 }, listedEvent.options[1]] },
    ]) {
      const invalidResponse = await submit({ ...registration, ...invalid });
      assert.equal(invalidResponse.status, 400);
    }
    assert.equal(savedRows.length, beforeRows + 1);
  } finally {
    ical.async.fromURL = originalFromURL;
    delete process.env.CALENDAR_ICS_URL;
  }
});

test("custom option details appear in both emails without a late fee", () => {
  const data = {
    name: "Test", event: "Event", eventDate: "20.01.2027", eventTime: "12:00",
    eventLocation: "Sofia", phone: "123", email: "test@example.test",
    finalPrice: "25 €", participantCount: 1, participantNames: ["Test"],
    optionDetails: ["Участник 1: Art <craft> (25 €)"],
  };
  const userEmail = getConfirmationEmailHTML(data);
  assert.match(userEmail, /Art &lt;craft&gt; \(25 €\)/);
  assert.doesNotMatch(userEmail, /EARLY BIRD|LAST MINUTE|дължимата сума е/);
  assert.match(getAdminNotificationHTML(data), /Art &lt;craft&gt; \(25 €\)/);
});
