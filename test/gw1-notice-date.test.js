const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

const filename = path.resolve(__dirname, '../app/views/projects/back-office/manage/GW1/v2/_routes.js');
const localRequire = createRequire(filename);
const routeModule = { exports: {} };
vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
  require(name) {
    return name === 'govuk-prototype-kit'
      ? { requests: { setupRouter: () => express.Router() } }
      : localRequire(name);
  },
  module: routeModule
}, { filename });

function submitDate(day, month, year, url = '/change-notice-date') {
  const session = {
    data: {},
    currentCaseRef: 'PLAN/000001',
    noticeOfIntentionDate: '01/08/2026',
    save(callback) { callback(); }
  };
  const response = {
    locals: {},
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    render(view, values) { this.view = view; this.values = values; },
    redirect(url) { this.redirectUrl = url; }
  };
  routeModule.exports.handle({
    method: 'POST',
    url,
    body: {
      'notice-of-intention-date-day': day,
      'notice-of-intention-date-month': month,
      'notice-of-intention-date-year': year,
      returnUrl: '/return-to-gateway'
    },
    session
  }, response, error => {
    if (error) throw error;
    assert.fail('Expected the notice-date route to handle the request');
  });
  return { session, response };
}

test('invalid notice dates show the error and keep the existing date', () => {
  for (const [day, month, year] of [
    ['', '', ''],
    ['12', '', '2026'],
    ['31', '2', '2026'],
    ['12x', '10', '2026']
  ]) {
    const { session, response } = submitDate(day, month, year);
    assert.equal(response.statusCode, 400);
    assert.equal(response.view, 'projects/back-office/manage/GW1/v2/change-notice-date');
    assert.equal(response.values.dateValidationError, 'Enter a valid date');
    assert.equal(response.values.noticeOfIntentionDate, [day, month, year].join('/'));
    assert.equal(response.values.returnUrl, '/return-to-gateway');
    assert.equal(session.noticeOfIntentionDate, '01/08/2026');
  }
});

test('a valid notice date is saved and returns to the gateway', () => {
  const { session, response } = submitDate('29', '2', '2028');
  assert.equal(session.noticeOfIntentionDate, '29/02/2028');
  assert.equal(response.redirectUrl, '/return-to-gateway');
});

test('Gateway 1 date forms show validation errors for invalid dates', () => {
  for (const url of [
    '/gateway-1-estimated',
    '/gateway-1-actual',
    '/gateway-1-sla-sent',
    '/gateway-1-sla-received'
  ]) {
    const { response } = submitDate('31', '2', '2026', url);
    assert.equal(response.statusCode, 400, url);
    assert.match(response.values.dateValidationError, /^Enter a valid /);
    assert.equal(response.values.noticeOfIntentionDate, '31/2/2026');
  }
  assert.equal(submitDate('31', '2', '2026', '/gateway-1-estimated').response.values.dateValidationError, 'Enter a valid date');
});
