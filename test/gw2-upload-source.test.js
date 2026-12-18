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

function documentLabels(caseOfficer) {
  let context;
  routeModule.exports.handle({
    method: 'GET',
    url: '/document-type/gateway-2-covering-letter',
    query: {},
    session: {
      data: {},
      caseOfficer,
      gw2v5UploadV3Documents: {
        procedural: [{ documentType: 'gateway-2-covering-letter', filename: 'report.pdf', originalname: 'report.pdf' }]
      }
    }
  }, {
    locals: {},
    render(view, values) {
      assert.equal(view, 'projects/back-office/manage/GW2/v5/document-management');
      context = values;
    }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the document management route to handle the request');
  });
  assert.ok(context);
  return context.managedDocuments.map(document => document.sourceLabel);
}

test('GW2 documents show and edit the evidence library link', () => {
  const session = { data: {}, save(callback) { callback(); } };
  const returnUrl = '/projects/back-office/manage/GW2/v5/gateway-2-documents';
  function request(method, url, body = {}, query = {}) {
    let result;
    routeModule.exports.handle({ method, url, body, query, session }, {
      locals: {},
      status(code) { this.statusCode = code; return this; },
      render(view, values) { result = { view, values, status: this.statusCode }; },
      redirect(location) { result = { location }; }
    }, error => {
      if (error) throw error;
      assert.fail(`No route handled ${method} ${url}`);
    });
    assert.ok(result);
    return result;
  }

  const emptyDocuments = request('GET', '/gateway-2-documents').values;
  assert.equal(emptyDocuments.examinationWebsite, '');
  const editExample = request('GET', '/examination-website', {}, { returnUrl }).values;
  assert.equal(editExample.returnUrl, returnUrl);
  assert.equal(editExample.examinationWebsite, emptyDocuments.exampleEvidenceLibrary);
  assert.equal(request('GET', '/examination-website').values.examinationWebsite, '');
  const invalid = request('POST', '/examination-website', { 'examination-website': '', returnUrl });
  assert.equal(invalid.status, 400);
  assert.equal(session.gateway2DocumentsNotificationMessage, undefined);
  assert.equal(request('POST', '/examination-website', {
    'examination-website': 'example.gov.uk/evidence', returnUrl
  }).location, returnUrl);
  const documents = request('GET', '/gateway-2-documents').values;
  assert.equal(documents.examinationWebsite, 'https://example.gov.uk/evidence');
  assert.equal(documents.examinationWebsiteHref, 'https://example.gov.uk/evidence');
  assert.equal(documents.notificationMessage, 'Evidence library link updated.');
  assert.equal(request('GET', '/gateway-2-documents').values.notificationMessage, '');
  assert.equal(request('GET', '/examination-website', {}, { returnUrl }).values.examinationWebsite, documents.examinationWebsite);

  session.examinationWebsite = 'javascript:alert(1)';
  assert.equal(request('GET', '/gateway-2-documents').values.examinationWebsiteHref, null);
  const template = fs.readFileSync(path.resolve(__dirname, '../app/views/projects/back-office/manage/GW2/v5/gateway-2-documents.html'), 'utf8');
  assert.ok(template.indexOf('Evidence library link') > template.indexOf('for document in additionalDocumentRows'));
  assert.ok(template.includes('/examination-website?returnUrl=/projects/back-office/manage/GW2/v5/gateway-2-documents'));
  assert.ok(template.includes('<a class="govuk-link" href="#">{{ exampleEvidenceLibrary }}</a>'));
  assert.match(template, /gateway-2-documents">Change<span class="govuk-visually-hidden"> evidence library link/);
});

test('back-office uploads show the case officer while submissions keep their label', () => {
  assert.deepEqual(Array.from(documentLabels('Alex Morgan')), ['GW2 submission', 'Alex Morgan']);
});

test('back-office uploads show when no case officer is assigned', () => {
  assert.deepEqual(Array.from(documentLabels('-')), ['GW2 submission', 'Not assigned']);
});

test('agenda and report management pages have their own labels', () => {
  for (const [url, title, isAgenda, isReport] of [
    ['/workshop-documents', 'agenda', true, false],
    ['/gateway-2-report', 'report', false, true]
  ]) {
    let rendered = false;
    routeModule.exports.handle({
      method: 'GET',
      url,
      query: {},
      session: { data: {} }
    }, {
      locals: {},
      render(view, values) {
        assert.equal(view, 'projects/back-office/manage/GW2/v5/document-management');
        assert.equal(values.document.title, title);
        assert.equal(Boolean(values.document.isAgenda), isAgenda);
        assert.equal(Boolean(values.document.isReport), isReport);
        rendered = true;
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the document management route to handle the request');
    });
    assert.ok(rendered);
  }
});

test('removing an agenda shows a one-time confirmation; cancelling does not', () => {
  const session = {
    data: {},
    gw2v3WorkshopDocuments: [{ filename: 'agenda.pdf', originalname: 'Workshop agenda.pdf' }],
    save(callback) { callback(); }
  };
  function remove(action) {
    let redirected = false;
    routeModule.exports.handle({
      method: 'POST',
      url: '/upload/v1/remove-confirm',
      body: { filename: 'agenda.pdf', returnTo: 'workshop-documents', action },
      session
    }, {
      locals: {},
      redirect(url) {
        assert.equal(url, '/projects/back-office/manage/GW2/v5/workshop-documents');
        redirected = true;
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the removal route to handle the request');
    });
    assert.ok(redirected);
  }
  function message() {
    let result;
    routeModule.exports.handle({
      method: 'GET', url: '/workshop-documents', query: {}, session
    }, {
      locals: {},
      render(view, values) { result = values.notificationMessage; }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the management route to handle the request');
    });
    return result;
  }

  remove('cancel');
  assert.equal(message(), '');
  assert.equal(session.gw2v3WorkshopDocuments.length, 1);
  remove('remove');
  assert.equal(session.gw2v3WorkshopDocuments.length, 0);
  assert.equal(message(), 'Workshop agenda.pdf deleted');
  assert.equal(message(), '');
});

test('adding documents from agenda management shows an upload confirmation there', () => {
  const session = {
    data: { fileData: [{ id: 'new.pdf', name: 'New agenda.pdf' }] },
    gw2v3WorkshopDocuments: [{ filename: 'old.pdf', originalname: 'Old agenda.pdf' }],
    save(callback) { callback(); }
  };
  let redirect;
  routeModule.exports.handle({
    method: 'POST',
    url: '/upload/v1/check-answers',
    body: { returnTo: 'workshop-documents' },
    session
  }, {
    locals: {},
    redirect(url) { redirect = url; }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the upload route to handle the request');
  });
  assert.equal(redirect, '/projects/back-office/manage/GW2/v5/workshop-documents');
  assert.equal(session.gw2v3WorkshopDocuments.length, 2);

  let message;
  routeModule.exports.handle({
    method: 'GET', url: '/workshop-documents', query: {}, session
  }, {
    locals: {},
    render(view, values) { message = values.notificationMessage; }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the management route to handle the request');
  });
  assert.equal(message, 'New agenda.pdf has been added to this plan.');
  assert.equal(session.gateway2DocumentsNotificationMessage, undefined);
});

test('agenda upload confirmations identify the current batch on the GW2 overview', () => {
  for (const [files, expected] of [
    [[{ id: 'one', name: 'Agenda.pdf' }], 'Agenda.pdf has been added to this plan.'],
    [[{ id: 'one', name: 'Agenda.pdf' }, { id: 'two', name: 'Notes.pdf' }], 'Agenda.pdf, Notes.pdf have been added to this plan.']
  ]) {
    const session = {
      data: { fileData: files },
      gw2v3WorkshopDocuments: [{ filename: 'old', originalname: 'Old agenda.pdf' }],
      save(callback) { callback(); }
    };
    let redirect;
    routeModule.exports.handle({
      method: 'POST', url: '/upload/v1/check-answers', body: { returnTo: 'gateway-2' }, session
    }, {
      locals: {},
      redirect(url) { redirect = url; }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the upload route to handle the request');
    });
    assert.equal(redirect, '/projects/back-office/manage/GW2/v5/gateway-2');
    assert.equal(session.notificationMessage, expected);
  }
});

test('adding documents from document management reports singular and plural counts', () => {
  const getSuccessMessage = files => {
    const session = {
      data: { fileData: files },
      gw2v5UploadV3DocumentType: 'procedural',
      gw2v5UploadV3DocumentKey: 'gateway-2-covering-letter',
      save(callback) { callback(); }
    };

    routeModule.exports.handle({
      method: 'POST',
      url: '/upload/v3/check-answers',
      body: {},
      session
    }, {
      locals: {},
      redirect(url) {
        assert.equal(url, '/projects/back-office/manage/GW2/v5/document-type/gateway-2-covering-letter');
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the document upload route to handle the request');
    });

    let notificationMessage;
    routeModule.exports.handle({
      method: 'GET',
      url: '/document-type/gateway-2-covering-letter',
      query: {},
      session
    }, {
      locals: {},
      render(view, values) {
        assert.equal(view, 'projects/back-office/manage/GW2/v5/document-management');
        notificationMessage = values.notificationMessage;
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the document management route to handle the request');
    });

    return notificationMessage;
  };

  assert.equal(getSuccessMessage([{ id: 'cover-letter.pdf', name: 'Cover letter.pdf' }]), '1 document added to this plan');
  assert.equal(getSuccessMessage([
    { id: 'cover-letter.pdf', name: 'Cover letter.pdf' },
    { id: 'policy-map.pdf', name: 'Policy map.pdf' }
  ]), '2 documents added to this plan');
});

test('removing a document from document management shows a removal confirmation', () => {
  const session = {
    data: {},
    gw2v5UploadV3Documents: {
      procedural: [{
        filename: 'cover-letter.pdf',
        originalname: 'Cover letter.pdf',
        documentType: 'gateway-2-covering-letter'
      }]
    },
    save(callback) { callback(); }
  };

  let redirect;
  routeModule.exports.handle({
    method: 'POST',
    url: '/upload/v3/document/v3-upload-cover-letter.pdf/remove-confirm',
    body: { action: 'remove' },
    session
  }, {
    locals: {},
    redirect(url) { redirect = url; }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the document removal route to handle the request');
  });
  assert.equal(redirect, '/projects/back-office/manage/GW2/v5/document-type/gateway-2-covering-letter');

  let notificationMessage;
  routeModule.exports.handle({
    method: 'GET',
    url: '/document-type/gateway-2-covering-letter',
    query: {},
    session
  }, {
    locals: {},
    render(view, values) {
      assert.equal(view, 'projects/back-office/manage/GW2/v5/document-management');
      notificationMessage = values.notificationMessage;
    }
  }, error => {
    if (error) throw error;
    assert.fail('Expected the document management route to handle the request');
  });

  assert.equal(notificationMessage, 'Document removed from this plan');
});

test('deleting a report confirms its name once and cancelling leaves it intact', () => {
  const session = {
    data: {},
    gw2v5IssueReportDocuments: [{ filename: 'stored.pdf', originalname: 'Gateway report.pdf' }],
    save(callback) { callback(); }
  };
  function submit(action) {
    let redirected = false;
    routeModule.exports.handle({
      method: 'POST',
      url: '/upload/v2/remove-confirm',
      body: { filename: 'stored.pdf', returnTo: 'gateway-2-report', action },
      session
    }, {
      locals: {},
      redirect(url) {
        assert.equal(url, '/projects/back-office/manage/GW2/v5/gateway-2-report');
        redirected = true;
      }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the report removal route to handle the request');
    });
    assert.ok(redirected);
  }
  function message() {
    let result;
    routeModule.exports.handle({
      method: 'GET', url: '/gateway-2-report', query: {}, session
    }, {
      locals: {},
      render(view, values) { result = values.notificationMessage; }
    }, error => {
      if (error) throw error;
      assert.fail('Expected the report management route to handle the request');
    });
    return result;
  }

  submit('cancel');
  assert.equal(session.gw2v5IssueReportDocuments.length, 1);
  assert.equal(message(), '');
  submit('remove');
  assert.equal(session.gw2v5IssueReportDocuments.length, 0);
  assert.equal(message(), 'Gateway report.pdf deleted');
  assert.equal(message(), '');
  submit('remove');
  assert.equal(message(), '');
});
