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

test('GW2 assessor journey returns to overview and keeps its legacy name in sync', () => {
  const session = {
    data: {},
    gw2v6AssessorContacts: [{ fullName: 'First' }],
    notificationMessage: 'An older message',
    save(callback) { callback(); }
  };
  const returnUrl = '/projects/back-office/manage/overview/v2/index';
  let result;
  const request = (method, url, body = {}, query = {}) => {
    result = undefined;
    routeModule.exports.handle({ method, url, body, query, session }, {
      locals: {},
      render(view, values) { result = { view, values }; },
      redirect(location) { result = { location }; },
      status(code) { this.statusCode = code; return this; },
      send(message) { result = { message, status: this.statusCode }; }
    }, error => {
      if (error) throw error;
      assert.fail(`Expected ${method} ${url} to be handled`);
    });
    return result;
  };
  assert.equal(request('POST', '/additional-contact', { fullName: 'Second', returnUrl }).location,
    `/projects/back-office/manage/GW2/v5/assessor-notification?returnUrl=${encodeURIComponent(returnUrl)}`);
  assert.equal(request('POST', '/assessor-notification', { returnUrl }).location, returnUrl);
  assert.equal(session.gw2v6NotificationMessage, 'Second appointed as a GW2 assessor.');
  assert.equal(request('GET', '/gateway-2').values.notificationMessage, 'Second appointed as a GW2 assessor.');
  session.notificationMessage = 'An older message';
  assert.equal(request('POST', '/additional-contact', { fullName: 'Updated', editIndex: '0', returnUrl }).location, returnUrl);
  assert.equal(session.gateway2AssessorName, 'Updated');
  assert.equal(request('POST', '/remove-assessor', { editIndex: '0', returnUrl }).location, returnUrl);
  assert.equal(session.gw2v6NotificationMessage, 'Updated removed as a GW2 assessor');
  assert.equal(request('GET', '/gateway-2').values.notificationMessage, 'Updated removed as a GW2 assessor');
  assert.equal(session.gateway2AssessorName, 'Second');
});

test('assessor appointment message appears after returning to the GW2 overview', () => {
  const session = {
    data: {},
    gw2v6AssessorContacts: [],
    notificationMessage: 'An older message',
    save(callback) { callback(); }
  };
  const request = (method, url, body = {}) => {
    let result;
    routeModule.exports.handle({ method, url, body, query: {}, session }, {
      locals: {},
      render(view, values) { result = { view, values }; },
      redirect(location) { result = { location }; }
    }, error => {
      if (error) throw error;
      assert.fail(`Expected ${method} ${url} to be handled`);
    });
    return result;
  };

  assert.equal(request('POST', '/additional-contact', { fullName: 'Alex Morgan' }).location,
    '/projects/back-office/manage/GW2/v5/assessor-notification');
  assert.equal(request('POST', '/assessor-notification').location,
    '/projects/back-office/manage/GW2/v5/gateway-2');
  assert.equal(request('GET', '/gateway-2').values.notificationMessage,
    'Alex Morgan appointed as a GW2 assessor.');
});
