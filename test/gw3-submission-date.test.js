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

for (const field of ['estimated', 'actual']) {
  test(`invalid ${field} submission dates show the requested message`, () => {
    for (const body of [{}, { 'date-day': '1' }, { 'date-day': '31', 'date-month': '2', 'date-year': '2026' }]) {
      let rendered = false;
      routeModule.exports.handle({
        method: 'POST',
        url: `/gateway-3-date/${field}`,
        body,
        session: { data: {} }
      }, {
        locals: {},
        status(code) { assert.equal(code, 400); return this; },
        render(view, values) {
          assert.equal(view, 'projects/back-office/manage/GW3/v5/gateway-3-date');
          assert.equal(values.error, 'Enter a valid date');
          rendered = true;
        }
      }, error => {
        if (error) throw error;
        assert.fail('Expected the submission date route to handle the request');
      });
      assert.ok(rendered);
    }
  });
}

test('confirming each GW3 outcome shows the matching success message', () => {
  for (const [outcome, message] of [
    ['Not ready', 'Outcome confirmed as not ready: resubmission required.'],
    ['Ready', 'Outcome confirmed as ready: proceed to examination.'],
    ['pass', 'Outcome confirmed as ready: proceed to examination.']
  ]) {
    for (const version of ['1', '2', '3']) {
      const session = {
        data: {},
        [`gw3v4Submission${version}DecisionOutcome`]: outcome,
        [`gw3v4Submission${version}DecisionReportFilename`]: 'report.pdf',
        [`gw3v4Submission${version}DecisionReportStoredFilename`]: 'report-id',
        save(callback) { callback(); }
      };
      let redirect;
      routeModule.exports.handle({
        method: 'POST',
        url: '/gateway-3-decision-check-answers',
        body: { submissionVersion: version },
        session
      }, {
        locals: {},
        redirect(url) { redirect = url; }
      }, error => {
        if (error) throw error;
        assert.fail('Expected the decision confirmation route to handle the request');
      });
      assert.match(redirect, /gateway-3\.html/);
      assert.equal(session.notificationMessage, message);
    }
  }
});

test('resubmission states show a Submission 2 heading even before documents arrive', () => {
  for (const [state, expected, count, issuedDecisions] of [
    ['initial', false, 4, {}],
    ['resubmission-no-docs', true, 0, {}],
    ['resubmission', true, 4, {}],
    ['pass', false, 4, { '1': { outcome: 'Ready' } }],
    ['pass', true, 4, { '1': { outcome: 'Not ready' } }]
  ]) {
    let values;
    routeModule.exports.handle({
      method: 'GET', url: '/gateway-3.html', query: { gateway3OverviewState: state }, session: { data: {}, gw3v5IssuedDecisions: issuedDecisions }
    }, {
      locals: {},
      render(view, context) { values = context; }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the GW3 overview route to handle the request');
    });
    assert.equal(values.isResubmissionRequired, expected);
    assert.equal(values.submission2DocumentsCount, count);
  }
  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/gateway-3.html'), 'utf8');
  assert.match(template, /{% if isResubmissionRequired %}\s*<h4 class="govuk-heading-m">Submission 2<\/h4>/);
  assert.match(template, /href="{{ submission1ReportHref }}">{{ 'View submission 1 report' if isResubmissionRequired else 'View report' }}/);
  for (const number of [2, 3]) {
    assert.ok(template.includes(`href="{{ submission${number}ReportHref }}">View submission ${number} report</a>`));
  }
});

test('resubmission page links identify the submission they refer to', () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/partials/decision-metadata.njk'), 'utf8');
  for (const [report, number] of [
    ['previousSubmissionDecision', 1],
    ['previousSubmission1Decision', 1],
    ['previousSubmission2Decision', 2]
  ]) {
    assert.ok(template.includes(`href="{{ ${report}.reportHref }}">View submission ${number} report</a>`));
    assert.ok(template.includes(`gateway-3-submission-${number}-documents">View submission ${number} documents</a>`));
  }
});

test('GW3 report deletion confirms the filename and preserves reports when cancelled', () => {
  const session = {
    data: { fileData: JSON.stringify([{ id: 'report-id', name: 'report.pdf' }]) },
    currentCaseRef: 'PLAN/000001',
    gw3v5IssuedDecisions: {
      '2': { caseRef: 'PLAN/000001', reportFilename: 'report.pdf', reportStoredFilename: 'report-id' }
    },
    save(callback) { callback(); }
  };
  let page;
  routeModule.exports.handle({
    method: 'GET', url: '/gateway-3-report/remove-confirm',
    query: { submissionVersion: '2', filename: 'report-id' }, session
  }, {
    locals: {},
    render(view, values) { page = values; }
  }, error => { if (error) throw error; });
  assert.equal(page.documentName, 'report.pdf');

  function submit(action) {
    let redirect;
    routeModule.exports.handle({
      method: 'POST', url: '/gateway-3-report/remove-confirm',
      body: { submissionVersion: '2', filename: 'report-id', action }, session
    }, {
      locals: {},
      redirect(url) { redirect = url; }
    }, error => { if (error) throw error; });
    assert.match(redirect, /gateway-3-report\/manage\?submissionVersion=2/);
  }
  submit('cancel');
  assert.equal(session.gw3v5IssuedDecisions['2'].reportStoredFilename, 'report-id');
  assert.equal(session.notificationMessage, undefined);
  submit('remove');
  assert.equal(session.gw3v5IssuedDecisions['2'].reportStoredFilename, '');
  assert.equal(session.notificationMessage, 'report.pdf deleted');
  assert.deepEqual(JSON.parse(session.data.fileData), []);

  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/gateway-3-report-remove-confirm.html'), 'utf8');
  assert.match(template, /Are you sure you want to delete {{ documentName }}\?/);
  assert.match(template, /This action cannot be undone\./);
  assert.match(template, /text: "Delete report"/);
});

test('submission 1 document sections have Document and Name table headings', () => {
  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/gateway-3-submission-1-documents.html'), 'utf8');
  const tables = Array.from(template.matchAll(/<table class="govuk-table app-document-table">([\s\S]*?)<\/table>/g));
  assert.equal(tables.length, 3);
  for (const [index, table] of tables.entries()) {
    assert.match(table[1], /<th scope="col"[^>]*>Document<\/th>/);
    assert.match(table[1], /<th scope="col"[^>]*>Name<\/th>/);
    assert.equal((table[1].match(/<th scope="row"/g) || []).length, [5, 5, 8][index]);
  }
});
