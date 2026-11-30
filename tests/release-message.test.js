"use strict";

// Exercise announcement persistence and rendering without requiring a Premiere host.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function createPanel(storage) {
  const window = {
    PMT_VERSION: "1.2.6",
    PMT_RELEASE_MESSAGE: { version: "1.2.6", en: "Hello <editor>\nNew feature", fr: "Bonjour" },
    PMT_NATIVE: { probe: () => ({ available: false }) },
    localStorage: storage
  };
  const node = { innerHTML: "", querySelector: () => null, querySelectorAll: () => [] };
  const source = fs.readFileSync(path.join(__dirname, "..", "src", "ui.js"), "utf8")
    .replace("root.PMT_UI = { mount };", "root.PMT_UI = { shouldShowReleaseMessage, closeReleaseMessage, render, bindEvents, show: () => { releaseMessageVisible = true; } };");
  vm.runInNewContext(source, { window, setTimeout, clearTimeout, console });
  return { window, node };
}

test("release message is shown once for the configured version", () => {
  const values = {};
  const storage = { getItem: (key) => values[key] || null, setItem: (key, value) => { values[key] = value; } };
  const { window, node } = createPanel(storage);
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), true);
  window.PMT_UI.show();
  window.PMT_UI.render(node);
  assert.match(node.innerHTML, /pmt-release-dialog/);
  assert.match(node.innerHTML, /Hello &lt;editor&gt;/);
  window.PMT_UI.closeReleaseMessage(node);
  assert.doesNotMatch(node.innerHTML, /pmt-release-dialog/);
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), false);
  window.PMT_VERSION = "1.2.7";
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), false);
  window.PMT_RELEASE_MESSAGE.version = "1.2.7";
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), true);
  window.PMT_RELEASE_MESSAGE.en = "";
  window.PMT_RELEASE_MESSAGE.fr = "";
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), false);
});

test("release message can be closed when storage is unavailable", () => {
  const storage = { getItem: () => { throw new Error("unavailable"); }, setItem: () => { throw new Error("unavailable"); } };
  const { window, node } = createPanel(storage);
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), true);
  window.PMT_UI.show();
  window.PMT_UI.closeReleaseMessage(node);
  assert.doesNotMatch(node.innerHTML, /pmt-release-dialog/);
});

// Reopen the announcement using the actual header button handler after dismissal.
test("version button reopens the dismissed message", () => {
  const values = { "pmt-dismissed-release": "1.2.6" };
  const storage = { getItem: (key) => values[key] || null, setItem: (key, value) => { values[key] = value; } };
  const { window, node } = createPanel(storage);
  const handlers = {};
  const versionButton = { getAttribute: () => null, addEventListener: (event, callback) => { handlers[event] = callback; } };
  node.querySelector = (selector) => selector === "#pmt-show-release" ? versionButton : null;
  window.PMT_UI.render(node);
  assert.doesNotMatch(node.innerHTML, /pmt-release-dialog/);
  handlers.click();
  assert.match(node.innerHTML, /pmt-release-dialog/);
  assert.match(node.innerHTML, /Hello &lt;editor&gt;/);
  window.PMT_UI.closeReleaseMessage(node);
  assert.equal(window.PMT_UI.shouldShowReleaseMessage(), false);
});
