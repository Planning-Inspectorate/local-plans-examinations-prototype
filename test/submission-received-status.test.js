const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

function loadStatusRouter(relativePath) {
  const filename = path.resolve(__dirname, relativePath);
  const localRequire = createRequire(filename);
  const routeModule = { exports: {} };
  const uploadKeys = {
    './_upload-miqs': { MIQ_DOCS_KEY: 'miqs' },
    './_upload-main-mods': { MAIN_MODS_DOCS_KEY: 'mainMods' },
    './_upload-examination-report': { EXAMINATION_REPORT_DOCUMENTS_KEY: 'examReport' },
    './_upload-final-report': { FINAL_REPORT_DOCUMENTS_KEY: 'finalReport' }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require(name) {
      if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
      return uploadKeys[name] || localRequire(name);
    },
    module: routeModule
  }, { filename });
  return routeModule.exports;
}

function setStatus(router, session, state) {
  let redirected = false;
  router.handle({
    method: 'GET', url: '/set-status', query: { state }, session, baseUrl: '/test'
  }, {
    redirect() { redirected = true; }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the status route to handle the request');
  });
  assert.ok(redirected);
}

test('GW3 received and later states populate the simulated submission date', () => {
  const router = loadStatusRouter('../app/views/projects/back-office/manage/GW3/v5/_set-status.js');
  const session = { data: {}, save(callback) { callback(); } };
  setStatus(router, session, 'initial');
  assert.equal(session.gateway3ActualDate, undefined);
  setStatus(router, session, 'submitted');
  assert.equal(session.gateway3ActualDate, '21 June 2026');
  setStatus(router, session, 'resubmission');
  assert.equal(session.gateway3ActualDate, '21 June 2026');
});

test('examination received and later states populate the simulated submission date', () => {
  const router = loadStatusRouter('../app/views/projects/back-office/manage/examination/v6/_set-status.js');
  const session = { data: {}, save(callback) { callback(); } };
  setStatus(router, session, 'submission-pending');
  assert.equal(session.examinationActualDate, undefined);
  setStatus(router, session, 'submission-received');
  assert.equal(session.examinationV3StatusState, 'submission-received');
  assert.equal(session.examinationActualDate, '20/9/2026');
  setStatus(router, session, 'exam-in-progress');
  assert.equal(session.examinationActualDate, '20/9/2026');
});

test('submission received rows link to their date forms', () => {
  for (const [relativePath, dateField, target] of [
    ['../app/views/projects/back-office/manage/GW2/v5/partials/_gateway-summary.njk', 'gateway2ActualDate', '/gateway-2-date/actual'],
    ['../app/views/projects/back-office/manage/GW3/v5/gateway-3.html', 'gateway3ActualDate', '/gateway-3-date/actual'],
    ['../app/views/projects/back-office/manage/examination/v6/examination.html', 'examinationActualDate', '/examination-actual']
  ]) {
    const template = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    const row = template.match(new RegExp(`<div class="govuk-summary-list__row">(?:(?!<\\/div>)[\\s\\S])*?${dateField}(?:(?!<\\/div>)[\\s\\S])*?<\\/div>`));
    assert.ok(row, relativePath);
    assert.ok(row[0].includes(target), relativePath);
  }
});

test('other examination submission date views remain unchanged', () => {
  for (const relativePath of [
    '../app/views/projects/back-office/manage/examination/v6/examination-hearings-flat.html',
    '../app/views/projects/back-office/manage/timetable/v2/timetable.html'
  ]) {
    const template = fs.readFileSync(path.resolve(__dirname, relativePath), 'utf8');
    const row = template.match(/<div class="govuk-summary-list__row">(?:(?!<\/div>)[\s\S])*?examinationActualDate(?:(?!<\/div>)[\s\S])*?<\/div>/);
    assert.ok(row, relativePath);
    assert.doesNotMatch(row[0], /<a\b/);
  }
});
