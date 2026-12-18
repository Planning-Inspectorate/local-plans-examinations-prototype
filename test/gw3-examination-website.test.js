const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const filename = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/_routes.js');
const localRequire = createRequire(filename);
const routeModule = { exports: {} };
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
  require(name) {
    if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
    if (name === './_set-status') return (req, res, next) => next();
    return localRequire(name);
  },
  module: routeModule,
  URL,
  URLSearchParams
}, { filename });

function submit(value, session) {
  let result;
  routeModule.exports.handle({
    method: 'POST',
    url: '/examination-website',
    body: { 'examination-website': value, returnUrl: '/projects/back-office/manage/GW3/v5/gateway-3' },
    session
  }, {
    locals: {},
    status(code) { assert.equal(code, 400); return this; },
    render(view, values) { result = { view, values }; },
    redirect(location) { result = { location }; }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the examination website route to handle the request');
  });
  assert.ok(result);
  return result;
}

test('empty and invalid website addresses show the GW2 validation message', () => {
  for (const value of ['', 'not-a-domain', 'https://bad-.example']) {
    const session = { data: {}, examinationWebsite: 'https://existing.example/' };
    const result = submit(value, session);
    assert.equal(result.view, 'projects/back-office/manage/GW3/v5/examination-website');
    assert.equal(result.values.error, 'Enter a valid link');
    assert.equal(result.values.examinationWebsite, value);
    assert.equal(session.examinationWebsite, 'https://existing.example/');
    assert.equal(session.notificationMessage, undefined);
  }
});

test('a valid website is saved and shows a one-time GW3 success banner', () => {
  const session = { data: {}, save(callback) { callback(); } };
  const result = submit('example.gov.uk/examination', session);
  assert.equal(result.location, '/projects/back-office/manage/GW3/v5/gateway-3');
  assert.equal(session.examinationWebsite, 'https://example.gov.uk/examination');
  for (const expected of ['Examination website link updated.', '']) {
    let view;
    routeModule.exports.handle({ method: 'GET', url: '/gateway-3', query: {}, session }, {
      locals: {},
      render(template, values) { view = values; }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the GW3 overview route to handle the request');
    });
    assert.equal(view.notificationMessage, expected);
  }
});
