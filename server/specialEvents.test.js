import { test } from "node:test";
import assert from "node:assert/strict";
import { isCustomEvent, parseEventOptions, formatEuro } from "./specialEvents.js";

test("parses numbered choices and decimal euro prices", () => {
  assert.equal(isCustomEvent("Event S! @Sofia"), true);
  assert.equal(isCustomEvent("S: Event"), false);
  assert.deepEqual(parseEventOptions("Text (1!Art, with flowers, 25€), (2!Tea, 20,50 €)"), [
    { id: "1", name: "Art, with flowers", priceCents: 2500 },
    { id: "2", name: "Tea", priceCents: 2050 },
  ]);
  assert.equal(formatEuro(2050), "20,5 €");
});

test("rejects malformed, duplicate or unsafe choices instead of offering partial pricing", () => {
  assert.deepEqual(parseEventOptions("(1!One, 25€), (2!Two, invalid)"), []);
  assert.deepEqual(parseEventOptions("(1!One, 25€), (1!Two, 20€)"), []);
  assert.deepEqual(parseEventOptions("(1!One, 999999999999999999€)"), []);
  assert.deepEqual(parseEventOptions(null), []);
});
