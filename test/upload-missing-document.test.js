const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const express = require('express');

function loadRouter(relativePath) {
  const filename = path.resolve(__dirname, '../app/views/projects/back-office/manage', relativePath);
  const localRequire = createRequire(filename);
  const routeModule = { exports: {} };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require(name) {
      if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => express.Router() } };
      if (name === './_set-status') return (req, res, next) => next();
      if (['_add-workshop', '_cancel-workshop'].includes(name.replace('./', ''))) return express.Router();
      return localRequire(name);
    },
    module: routeModule,
    URL,
    URLSearchParams
  }, { filename });
  return routeModule.exports;
}

function request(router, method, url, session, query = {}, body = {}) {
  let result;
  router.handle({ method, url, query, body, baseUrl: '/examination/v6', session }, {
    locals: {},
    redirect(location) { result = { location }; },
    render(view, values) { result = { view, values }; }
  }, error => {
    if (error) throw error;
    assert.fail(`Route was not handled: ${method} ${url}`);
  });
  assert.ok(result);
  return result;
}

const gw2 = loadRouter('GW2/v5/_routes.js');
const routes = [
  { router: gw2, url: '/upload/v1/upload-bo', storedKey: 'gw2v3WorkshopDocuments' },
  { router: gw2, url: '/upload/v2/upload-bo', storedKey: 'gw2v5IssueReportDocuments' },
  { router: gw2, url: '/upload/v3/upload-bo', submission: true },
  { router: loadRouter('examination/v6/_upload-miqs.js'), url: '/upload/miq/upload-bo', storedKey: 'examinationV3MiqDocuments' },
  { router: loadRouter('examination/v6/_upload-main-mods.js'), url: '/upload/main-mods/upload-bo', storedKey: 'examinationV3MainModsDocuments' },
  { router: loadRouter('examination/v6/_upload-examination-report.js'), url: '/upload/examination-report/upload-bo', storedKey: 'examinationReportDocuments' },
  { router: loadRouter('examination/v6/_upload-final-report.js'), url: '/upload/final-report/upload-bo', storedKey: 'finalReportDocuments' }
];

function session() {
  return {
    data: {},
    gw2v5UploadV3DocumentType: 'procedural',
    gw2v5UploadV3DocumentKey: 'gateway-2-covering-letter',
    save(callback) { callback(); }
  };
}

for (const route of routes) {
  test(`${route.url} requires a document and accepts uploaded or saved documents`, () => {
    const empty = session();
    assert.match(request(route.router, 'POST', route.url, empty).location, /upload-bo\?.*uploadError=1/);
    const page = request(route.router, 'GET', route.url, empty, { uploadError: '1' });
    assert.equal(page.values.uploadMissingError, true);

    const uploaded = session();
    uploaded.data.fileData = JSON.stringify([{ id: 'report.pdf', name: 'report.pdf' }]);
    assert.match(request(route.router, 'POST', route.url, uploaded).location, /check-answers/);

    if (route.storedKey) {
      const saved = session();
      saved[route.storedKey] = [{ filename: 'saved.pdf', originalname: 'saved.pdf' }];
      assert.match(request(route.router, 'POST', route.url, saved).location, /check-answers/);
    }
  });
}

test('issuing the final report sets the examination report success message', () => {
  const router = routes.find(route => route.storedKey === 'finalReportDocuments').router;
  const uploaded = session();
  uploaded.data.fileData = JSON.stringify([{ id: 'report.pdf', name: 'report.pdf' }]);
  uploaded.planSoundness = 'Sound';
  assert.equal(request(router, 'POST', '/upload/final-report/check-answers', uploaded).location, '/examination/v6/examination');
  assert.equal(uploaded.notificationMessage, 'Examination report has been issued');
  assert.equal(uploaded.examinationV3StatusState, 'report-issued');
  assert.equal(uploaded.finalReportDocuments[0].originalname, 'report.pdf');
});

test('upload errors link to the file input and use the requested message', () => {
  const include = fs.readFileSync(path.resolve(__dirname, '../app/views/includes/back-office/multiple-document-upload.html'), 'utf8');
  const gw1 = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-upload.html'), 'utf8');
  const gw3 = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW3/v5/gateway-3-decision-upload.html'), 'utf8');
  for (const template of [include, gw1, gw3]) {
    assert.match(template, /href="#documents">Select a document to upload/);
    assert.match(template, /Error:<\/span> Select a document to upload/);
    assert.match(template, /id="upload-missing-summary"/);
    assert.match(template, /id="upload-missing-error"/);
  }
  assert.match(include, /aria-describedby="upload-missing-error" aria-invalid="true"/);
  assert.match(include, /Wait for all files to finish uploading/);
});

test('GW1 signed SLA upload shows an error when no document is selected', () => {
  const router = loadRouter('GW1/v2/_routes.js');
  const empty = session();
  const result = request(router, 'POST', '/gateway-1-signed-sla-upload', empty);
  assert.match(result.location, /error=missing-docs/);
  const page = request(router, 'GET', '/gateway-1-signed-sla-upload', empty, { error: 'missing-docs' });
  assert.equal(page.values.showUploadError, true);

  const uploaded = session();
  uploaded.data.fileData = JSON.stringify([{ id: 'sla.pdf', name: 'sla.pdf' }]);
  assert.match(request(router, 'POST', '/gateway-1-signed-sla-upload', uploaded).location, /gateway-1-signed-sla-check/);
  assert.equal(uploaded.gw1v2PendingSignedSlaDocuments[0].originalname, 'sla.pdf');
});

test('GW1 signed SLA overview links to the document and its management page', () => {
  const router = loadRouter('GW1/v2/_routes.js');
  const uploaded = session();
  uploaded.currentCaseRef = 'PLAN-000001';
  uploaded.gw1v2SignedSlaDocuments = [{
    filename: 'sla-file-id',
    originalname: 'signed-sla.pdf',
    uploadedAt: '2026-12-09T12:00:00.000Z'
  }];
  uploaded.gateway1SignedSlaFilename = 'signed-sla.pdf';

  const overview = request(router, 'GET', '/gateway-1', uploaded);
  assert.equal(overview.values.signedSlaDocuments[0].filename, 'sla-file-id');

  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW1/v2/gateway-1.html'), 'utf8');
  assert.match(template, /View document/);
  assert.match(template, /gateway-1-signed-sla-manage/);
  assert.ok(template.indexOf('<dt class="govuk-summary-list__key">SLA received</dt>') > template.indexOf('<dt class="govuk-summary-list__key">Signed SLA</dt>'));

  const manage = request(router, 'GET', '/gateway-1-signed-sla-manage', uploaded);
  assert.equal(manage.view, 'projects/back-office/manage/GW1/v2/gateway-1-signed-sla-manage');
  assert.equal(manage.values.managedDocuments[0].fileHref, '/projects/back-office/manage/documents/download/sla-file-id');
  assert.equal(manage.values.managedDocuments[0].removeHref, '/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-remove-confirm?filename=sla-file-id');
  assert.equal(manage.values.addUrl, '/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-upload?returnUrl=/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-manage');
  const manageTemplate = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-manage.html'), 'utf8');
  assert.match(manageTemplate, /govuk-table__cell govuk-!-text-align-right"><a class="govuk-link" href="{{ document\.removeHref }}">Delete/);
});

test('GW1 signed SLA management removes only the selected document', () => {
  const router = loadRouter('GW1/v2/_routes.js');
  const uploaded = session();
  uploaded.currentCaseRef = 'PLAN-000001';
  uploaded.gw1v2SignedSlaDocuments = [
    { filename: 'first-file', originalname: 'first.pdf' },
    { filename: 'second-file', originalname: 'second.pdf' }
  ];
  uploaded.gateway1SignedSlaFilename = 'first.pdf';

  const confirmation = request(router, 'GET', '/gateway-1-signed-sla-remove-confirm', uploaded, { filename: 'first-file' });
  assert.equal(confirmation.values.documentName, 'first.pdf');

  const result = request(router, 'POST', '/gateway-1-signed-sla-remove-confirm', uploaded, {}, {
    action: 'remove',
    filename: 'first-file'
  });
  assert.equal(result.location, '/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-manage');
  assert.deepEqual(uploaded.gw1v2SignedSlaDocuments.map(document => document.filename), ['second-file']);
  assert.equal(uploaded.gateway1SignedSlaFilename, 'second.pdf');
  let manage = request(router, 'GET', '/gateway-1-signed-sla-manage', uploaded);
  assert.equal(manage.values.notificationMessage, 'first.pdf deleted');

  uploaded.gw1v2SignedSlaDocuments = [{ filename: 'last-file', originalname: 'last.pdf' }];
  uploaded.gateway1SlaReceivedDate = '09/12/2026';
  const lastResult = request(router, 'POST', '/gateway-1-signed-sla-remove-confirm', uploaded, {}, {
    action: 'remove',
    filename: 'last-file'
  });
  assert.equal(lastResult.location, '/projects/back-office/manage/GW1/v2/gateway-1-signed-sla-manage');
  assert.deepEqual(uploaded.gw1v2SignedSlaDocuments, []);
  assert.equal(uploaded.gateway1SlaReceivedDate, undefined);
  manage = request(router, 'GET', '/gateway-1-signed-sla-manage', uploaded);
  assert.equal(manage.values.notificationMessage, 'last.pdf deleted');
});

test('GW3 requires a report and preserves the submission and return URL on error', () => {
  const router = loadRouter('GW3/v5/_routes.js');
  let location;
  router.handle({
    method: 'POST',
    url: '/gateway-3-decision-upload',
    body: { submissionVersion: '2', returnUrl: '/return-here' },
    session: session()
  }, {
    locals: {},
    redirect(url) { location = url; }
  }, error => { if (error) throw error; });
  assert.match(location, /submissionVersion=2/);
  assert.match(location, /returnUrl=%2Freturn-here/);
  assert.match(location, /showUploadError=1/);
});

test('selecting files clears the missing error and keeps the uploading warning and Cancel link working', () => {
  const listeners = {};
  const elements = {};
  const fileInput = {
    addEventListener(event, handler) { listeners[event] = handler; },
    removeAttribute(name) { delete this[name]; }
  };
  const form = {
    addEventListener(event, handler) { listeners[event] = handler; },
    appendChild() {}
  };
  const area = {
    closest() { return form; },
    addEventListener(event, handler) { listeners[event] = handler; },
    parentNode: { insertBefore(element) { elements.progress = element; } }
  };
  const table = { appendChild() {}, innerHTML: '' };
  const group = { classList: { add() {}, remove() {} } };
  const progressError = { style: {} };
  let missingRemoved = 0;
  elements['upload-missing-summary'] = { remove() { missingRemoved++; } };
  elements['upload-missing-error'] = { remove() { missingRemoved++; } };
  const document = {
    getElementById(id) {
      return { documents: fileInput, filesTableGroup: group, filesTableError: progressError, ...elements }[id];
    },
    querySelector(selector) {
      return { '.moj-multi-file-upload__upload': area, '#filesTable tbody': table, '.upload-progress-error-summary': elements.progress }[selector];
    },
    querySelectorAll(selector) {
      return selector === '.uploading-row' ? [{ querySelector: () => ({ textContent: '20%' }) }] : [];
    },
    addEventListener(event, handler) { listeners[event] = handler; },
    createElement() {
      return { dataset: {}, style: {}, setAttribute() {}, querySelector: () => ({}), scrollIntoView() {}, remove() {} };
    }
  };
  const script = fs.readFileSync(path.resolve(__dirname, '../app/assets/javascripts/application.js'), 'utf8');
  vm.runInNewContext(`${script}\ninitMultiDocumentUploadV5()`, {
    document,
    window: { GOVUKPrototypeKit: { documentReady() {} } },
    setInterval() {}
  });
  listeners.change({ target: { files: [{ name: 'report.pdf' }] } });
  assert.equal(missingRemoved, 2);
  let prevented = false;
  listeners.submit({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.match(elements.progress.innerHTML, /Wait for all files to finish uploading/);
  prevented = false;
  listeners.click({
    target: { closest() { return { textContent: 'Cancel', closest: () => null }; } },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, false);
});
