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

test('report publication date uses the requested heading and validation message', () => {
  for (const body of [{}, { 'date-day': '1' }, { 'date-day': '31', 'date-month': '2', 'date-year': '2026' }]) {
    let rendered = false;
    routeModule.exports.handle({
      method: 'POST', url: '/gateway-2-date/report-published', body, session: { data: {} }
    }, {
      locals: {},
      status(code) { assert.equal(code, 400); return this; },
      render(view, values) {
        assert.equal(view, 'projects/back-office/manage/GW2/v5/gateway-2-date');
        assert.equal(values.dateTitle, 'When was the report published?');
        assert.equal(values.error, 'Enter valid date');
        rendered = true;
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the publication date route to handle the request');
    });
    assert.ok(rendered);
  }
});

test('saving a valid report publication date shows the requested success message', () => {
  const session = { data: {}, save(callback) { callback(); } };
  let redirected = false;
  routeModule.exports.handle({
    method: 'POST',
    url: '/gateway-2-date/report-published',
    body: { 'date-day': '27', 'date-month': '10', 'date-year': '2026' },
    session
  }, {
    locals: {},
    redirect(url) {
      assert.equal(url, '/projects/back-office/manage/GW2/v5/gateway-2');
      redirected = true;
    }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the publication date route to handle the request');
  });
  assert.ok(redirected);
  assert.equal(session.gateway2ReportPublishedDate, '27/10/2026');
  assert.equal(session.notificationMessage, 'GW2 report publication date saved');
});
