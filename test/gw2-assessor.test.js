const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const filename = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW2/v5/_routes.js');
const localRequire = createRequire(filename);
const routeModule = { exports: {} };
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
  require(name) {
    if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
    if (['_add-workshop', '_cancel-workshop', '_set-status'].includes(name.replace('./', ''))) return express.Router();
    return localRequire(name);
  },
  module: routeModule,
  URL
}, { filename });

for (const [url, view] of [
  ['/gateway-2-assessor-name', 'gateway-2-assessor-name'],
  ['/additional-contact', 'additional-contact']
]) {
  test(`${view} shows the assessor name error when submitted empty`, () => {
    let rendered = false;
    routeModule.exports.handle({
      method: 'POST',
      url,
      body: {},
      session: { data: {} }
    }, {
      locals: {},
      status() { return this; },
      render(template, values) {
        assert.equal(template, `projects/back-office/manage/GW2/v5/${view}`);
        assert.equal(values.error, "Select the assessor's name");
        rendered = true;
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the assessor route to handle the request');
    });
    assert.ok(rendered);
  });
}

