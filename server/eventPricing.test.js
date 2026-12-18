import { test } from "node:test";
import assert from "node:assert/strict";
import { getEventPrices, isPromoAvailable } from "./eventPricing.js";

test("uses the event date to select prices across the 2027 boundary", () => {
  assert.deepEqual(getEventPrices("31.12.2026, четвъртък"), { earlyBird: 18, regular: 21 });
  assert.deepEqual(getEventPrices("01.01.2027, петък"), { earlyBird: 20, regular: 25 });
  assert.deepEqual(getEventPrices("01.01.2028"), { earlyBird: 20, regular: 25 });
});

test("rejects missing and invalid event dates", () => {
  for (const date of ["", "not a date", "31.02.2027", null]) {
    assert.equal(getEventPrices(date), null);
  }
});

test("promo codes are available only for valid event dates from 2027 onward", () => {
  assert.equal(isPromoAvailable("31.12.2026"), false);
  assert.equal(isPromoAvailable("01.01.2027, петък"), true);
  assert.equal(isPromoAvailable("01.01.2028"), true);
  assert.equal(isPromoAvailable("31.02.2027"), false);
});
