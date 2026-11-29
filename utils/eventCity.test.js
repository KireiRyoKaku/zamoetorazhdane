import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getEventCity, getEventDisplayName } from "./eventCity.js";

test("city markers set the badge and are removed from the displayed title", () => {
  assert.equal(getEventCity("Среща @Plovdiv", "София"), "plovdiv");
  assert.equal(getEventCity("@SOFIA Среща", "Пловдив"), "sofia");
  assert.equal(getEventDisplayName("Среща @Plovdiv с майки"), "Среща с майки");
  assert.equal(getEventDisplayName("@SOFIA Среща"), "Среща");
});

test("Bulgarian city markers set badges and are removed from display names", () => {
  assert.equal(getEventCity("Vision Board Party @Пловдив", "ул. Тест 1"), "plovdiv");
  assert.equal(getEventCity("Vision Board Party @София", "ул. Тест 2"), "sofia");
  assert.equal(getEventCity("@СОФИЯ Среща", "Пловдив"), "sofia");
  assert.equal(getEventDisplayName("Vision Board Party @Пловдив"), "Vision Board Party");
  assert.equal(getEventDisplayName("Vision Board Party @София"), "Vision Board Party");
});

test("only complete city markers are removed", () => {
  const title = "Email test@sofia.com and @SofiaCity or @Софияград";
  assert.equal(getEventDisplayName(title), title);
  assert.equal(getEventCity(title, "Варна"), null);
});

test("location-based badges remain available without title markers", () => {
  assert.equal(getEventCity("Среща", "София, ул. Пиротска 5"), "sofia");
  assert.equal(getEventCity("Среща", "Plovdiv, Main Street"), "plovdiv");
  assert.equal(getEventCity("Среща", "https://example.com/sofia"), null);
  assert.equal(getEventCity("Среща", "Варна"), null);
});
