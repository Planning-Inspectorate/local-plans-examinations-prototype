const govukPrototypeKit = require('govuk-prototype-kit');
const router = govukPrototypeKit.requests.setupRouter();
const { DateTime } = require('luxon');

const WORKSHOP_DOCS_KEY = 'gw2v3WorkshopDocuments';
const ISSUE_REPORT_DOCS_KEY = 'gw2v5IssueReportDocuments';
const GW2_DOCUMENTS_KEY = 'gw2v5Documents';
const GW2_V3_SELECTED_TYPE_KEY = 'gw2v5UploadV3DocumentType';
const GW2_V3_SELECTED_DOCUMENT_KEY = 'gw2v5UploadV3DocumentKey';
const GW2_V3_UPLOADED_DOCS_KEY = 'gw2v5UploadV3Documents';
const GW2_V3_RECEIVED_DATE_KEY = 'gw2v5UploadV3ReceivedDate';
const GW2_V3_REPLACE_DOCUMENT_ID_KEY = 'gw2v5UploadV3ReplaceDocumentId';
const GW2_CONSULTATION_NOT_PROVIDED_KEY = 'gw2v5ConsultationNotProvided';
const ISSUE_REPORT_SUCCESS_MESSAGE = 'Gateway 2 report has been issued.';
const GW2_DOCUMENTS_URL = '/projects/back-office/manage/GW2/v5/gateway-2-documents';
const EXAMPLE_EVIDENCE_LIBRARY = 'https://www.example.gov.uk/evidence-library';
const GW2_DATE_FIELDS = {
  estimated: {
    sessionKey: 'gateway2EstimatedDate',
    title: 'When is the GW2 submission expected?',
    label: 'date',
    blankDateArticle: 'an'
  },
  actual: {
    sessionKey: 'gateway2ActualDate',
    title: 'When was the GW2 submission received?',
    label: 'Gateway 2 submission received date',
    blankDateArticle: 'the'
  },
  'report-published': {
    sessionKey: 'gateway2ReportPublishedDate',
    title: 'When was the report published?',
    label: 'Gateway 2 report published date',
    blankDateArticle: 'the',
    errorMessage: 'Enter valid date'
  }
};

const RETURN_TO_FALLBACK = 'gateway-2';
const RETURN_TO_MAP = {
  'gateway-2': '/projects/back-office/manage/GW2/v5/gateway-2',
  'gateway-2-alt': '/projects/back-office/manage/GW2/v5/gateway-2-alt',
  'workshop-documents': '/projects/back-office/manage/GW2/v5/workshop-documents',
  'gateway-2-report': '/projects/back-office/manage/GW2/v5/gateway-2-report',
  'check-answers-v1': '/projects/back-office/manage/GW2/v5/upload/v1/check-answers',
  'upload-bo-v1': '/projects/back-office/manage/GW2/v5/upload/v1/upload-bo',
  'check-answers-v2': '/projects/back-office/manage/GW2/v5/upload/v2/check-answers',
  'upload-bo-v2': '/projects/back-office/manage/GW2/v5/upload/v2/upload-bo'
};

function getReturnPath(returnTo) {
  return RETURN_TO_MAP[returnTo] || RETURN_TO_MAP[RETURN_TO_FALLBACK];
}

function getReturnTo(req, fallback = RETURN_TO_FALLBACK) {
  const requestedReturnTo =
    (req.query && req.query.returnTo) ||
    (req.body && req.body.returnTo) ||
    req.session.gw2v5UploadReturnTo ||
    fallback;

  return Object.prototype.hasOwnProperty.call(RETURN_TO_MAP, requestedReturnTo)
    ? requestedReturnTo
    : RETURN_TO_FALLBACK;
}

function withReturnTo(path, returnTo) {
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}returnTo=${encodeURIComponent(returnTo)}`;
}

function formatDateForDisplay(dateString) {
  if (!dateString || dateString === 'Not provided') return 'Not provided';

  const slashParsed = DateTime.fromFormat(dateString, 'd/M/yyyy');
  if (slashParsed.isValid) {
    return slashParsed.toFormat('d MMMM yyyy');
  }

  return dateString;
}

function getGateway2DateInputValues(dateString) {
  const value = String(dateString || '').trim();
  let date = DateTime.fromFormat(value, 'd/M/yyyy', { locale: 'en-GB' });
  if (!date.isValid) date = DateTime.fromFormat(value, 'd MMMM yyyy', { locale: 'en-GB' });
  return date.isValid
    ? { day: String(date.day), month: String(date.month), year: String(date.year) }
    : { day: '', month: '', year: '' };
}

function getGateway2DateValidationError(day, month, year, fieldLabel, blankDateArticle = 'a') {
  if (!day && !month && !year) return `Enter ${blankDateArticle} ${fieldLabel}`;
  if (!day || !month || !year) return `Enter a valid ${fieldLabel}`;

  const date = DateTime.fromFormat(`${day}/${month}/${year}`, 'd/M/yyyy', { locale: 'en-GB' });
  if (!date.isValid || date.day !== Number(day) || date.month !== Number(month) || date.year !== Number(year)) {
    return `Enter a valid ${fieldLabel}`;
  }

  return '';
}

function normalizeExaminationWebsite(value) {
  const trimmedValue = String(value || '').trim();
  if (!trimmedValue) return '';

  const urlValue = /^https?:\/\//i.test(trimmedValue) ? trimmedValue : `https://${trimmedValue}`;
  try {
    const url = new URL(urlValue);
    const hostname = url.hostname.replace(/\.$/, '');
    const hostnameParts = hostname.split('.');
    const validDomain = hostnameParts.length >= 2
      && hostnameParts[hostnameParts.length - 1].length >= 2
      && hostnameParts.every((part) => part.length > 0 && part.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(part));
    const validIpv4Address = hostnameParts.length === 4 && hostnameParts.every((part) => /^\d{1,3}$/.test(part));
    return ['http:', 'https:'].includes(url.protocol) && (validDomain || validIpv4Address) ? url.toString() : null;
  } catch (error) {
    return null;
  }
}

function formatAssessorDateForDisplay(dateString) {
  if (!dateString) return 'Not provided';

  const parsed = DateTime.fromISO(String(dateString));
  if (parsed.isValid) return parsed.toFormat('d MMMM yyyy');

  return formatDateForDisplay(dateString);
}

function formatDocumentDateForDisplay(dateString) {
  if (!dateString || dateString === 'Not provided') return 'Not provided';

  const slashParsed = DateTime.fromFormat(String(dateString), 'd/M/yyyy');
  if (slashParsed.isValid) return slashParsed.toFormat('d MMMM yyyy');

  const isoParsed = DateTime.fromISO(String(dateString));
  if (isoParsed.isValid) return isoParsed.toFormat('d MMMM yyyy');

  return dateString;
}

function formatTimestampForDisplay(timestamp) {
  if (!timestamp || timestamp === 'Not provided') return 'Not provided';

  const parsed = DateTime.fromISO(timestamp);
  if (!parsed.isValid) return 'Not provided';

  return parsed.toFormat('d MMMM yyyy');
}

function cloneDeep(value) {
  return JSON.parse(JSON.stringify(value));
}

function getDefaultGateway2Documents() {
  const seedDate = '2026-05-20T10:00:00.000Z';

  return [
    {
      id: 'gateway-2-covering-letter',
      category: 'procedural',
      source: 'frontOffice',
      title: 'Gateway 2 cover letter',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'GW2_cover_letter.docx', uploadedAt: seedDate }]
    },
    {
      id: 'local-plan-timetable',
      category: 'procedural',
      source: 'frontOffice',
      title: 'Local plan timetable',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'plan_timetable.csv', uploadedAt: seedDate }]
    },
    {
      id: 'project-initiation-document',
      category: 'procedural',
      source: 'frontOffice',
      title: 'Project initiation document',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'PID.docx', uploadedAt: seedDate }]
    },
    {
      id: 'draft-statement-of-compliance',
      category: 'procedural',
      source: 'frontOffice',
      title: 'Draft statement of compliance',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'GW2_compliance_statement.docx', uploadedAt: seedDate }]
    },
    {
      id: 'draft-statement-of-soundness',
      category: 'procedural',
      source: 'frontOffice',
      title: 'Draft statement of soundness',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'GW2_soundness_statement.docx', uploadedAt: seedDate }]
    },
    {
      id: 'notice-of-intention',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Notice of intention to commence local plan preparation',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'notice_of_intention.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'scoping-consultation-documents',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Scoping consultation documents',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'scoping_full.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'scoping-feedback-summary',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Summary of scoping consultation feedback',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'scoping_summary.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'gateway-1-self-assessment',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Gateway 1 self-assessment',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'self-assessment.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'consultation-full-pack',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Consultation on proposed local plan content and evidence',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'proposed_plan_full.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'consultation-summary-pack',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Summary of consultation on proposed local plan content and evidence',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'proposed_plan_summary.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'evidence-engagement',
      category: 'consultation',
      source: 'frontOffice',
      title: 'Evidence of engagement with plan-making authorities and relevant bodies',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'evidence_summary.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'vision-aims',
      category: 'planContent',
      source: 'frontOffice',
      title: 'Vision, aims, objectives, up to 10 outcomes',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'vision-document.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'spatial-strategy',
      category: 'planContent',
      source: 'frontOffice',
      title: 'Spatial strategy option or spatial strategy',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'spatial-strategy.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'other-plan',
      category: 'planContent',
      source: 'frontOffice',
      title: 'Other plan content',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'another-local-plan-doc.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'policy-map',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Latest policies map',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'policies-map.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'list-of-evidence-documents',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'List of evidence documents with completion dates',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'list-of-evidence-documents.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'housing-requirement',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Progress towards setting a housing requirement and evidence such as a housing needs assessment and strategic housing market assessment',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'housing-requirement.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'housing-trajectory',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Progress and evidence towards identifying needs for Traveller accommodation such as an accommodation assessment',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'housing-trajectory.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'other-development-needs-and-supply',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Progress and evidence towards setting other development needs and supply (like employment or retail)',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'other-development-needs-and-supply.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'habitats-and-environmental-assessments',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Progress on assessments required by the Habitats Regulations and the Environmental Assessment Regulations',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'habitats-and-environmental-assessments.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'other-evidence-documents',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Topic papers (up to 5 issues, max 2,000 words each)',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'other-evidence-documents.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'site-selection-approach',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Site selection approach and evidence',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'site-selection-approach.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'green-belt-review',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Green belt review',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'green-belt-review.pdf', uploadedAt: seedDate }]
    },
    {
      id: 'evidence-related-to-soundness',
      category: 'planEvidence',
      source: 'frontOffice',
      title: 'Evidence related to the matters of soundness to be discussed',
      status: 'Received',
      versions: [{ versionNumber: 1, fileName: 'evidence-related-to-soundness.pdf', uploadedAt: seedDate }]
    }
  ];
}

function getGateway2Documents(req) {
  if (Array.isArray(req.session[GW2_DOCUMENTS_KEY])) {
    const existingDocuments = req.session[GW2_DOCUMENTS_KEY];

    getDefaultGateway2Documents().forEach((seededDocument) => {
      const existingDocument = existingDocuments.find((document) => document.id === seededDocument.id);
      if (!existingDocument) {
        existingDocuments.push(cloneDeep(seededDocument));
      } else if (!existingDocument.source || existingDocument.source === 'frontOffice') {
        const latestVersion = getLatestGateway2DocumentVersion(existingDocument);
        const oldSeededFileName = {
          'gateway-2-covering-letter': 'GW2_covering_letter.docx',
          'gateway-1-self-assessment': 'self_assessment.pdf'
        }[seededDocument.id];

        existingDocument.title = seededDocument.title;
        if (latestVersion && oldSeededFileName && latestVersion.fileName === oldSeededFileName) {
          latestVersion.fileName = seededDocument.versions[0].fileName;
        }
      }
    });

    existingDocuments.forEach((document) => {
      if (!document.source) {
        document.source = document.id && document.id.startsWith('v3-upload-')
          ? 'backOffice'
          : 'frontOffice';
      }
    });
    return existingDocuments;
  }

  const seededDocuments = getDefaultGateway2Documents();
  req.session[GW2_DOCUMENTS_KEY] = cloneDeep(seededDocuments);
  return req.session[GW2_DOCUMENTS_KEY];
}

function getGateway2DocumentById(req, documentId) {
  const documents = getGateway2Documents(req);
  return documents.find((doc) => doc.id === documentId) || null;
}

function getLatestGateway2DocumentVersion(document) {
  if (!document || !Array.isArray(document.versions) || document.versions.length === 0) {
    return null;
  }

  return document.versions[document.versions.length - 1];
}

function getGateway2DocumentStatusTagClass(status) {
  if (status === 'Validated') return 'govuk-tag govuk-tag--green';
  if (status === 'Invalid') return 'govuk-tag govuk-tag--red';
  if (status === 'Incomplete') return 'govuk-tag govuk-tag--blue';
  if (status === 'Ready to validate') return 'govuk-tag govuk-tag--yellow';
  return 'govuk-tag govuk-tag--grey';
}

function buildGateway2DocumentForView(document) {
  const latestVersion = getLatestGateway2DocumentVersion(document);
  const isV3UploadedDocument = document.id && document.id.startsWith('v3-upload-');
  const latestFileHref = latestVersion
    ? `/projects/back-office/manage/documents/download/${encodeURIComponent(latestVersion.storedFilename || latestVersion.fileName)}`
    : '';

  return {
    ...document,
    currentVersionNumber: latestVersion ? latestVersion.versionNumber : '-',
    latestFileName: latestVersion ? latestVersion.fileName : '-',
    latestUploadedAtDisplay: latestVersion ? formatTimestampForDisplay(latestVersion.uploadedAt) : 'Not provided',
    receivedDateDisplay: document.receivedDate ? formatDocumentDateForDisplay(document.receivedDate) : '',
    categoryLabel: getV3DocumentTypeLabel(document.category),
    source: document.source || (isV3UploadedDocument ? 'backOffice' : 'frontOffice'),
    isV3UploadedDocument,
    latestFileHref,
    fileChangeUrl: isV3UploadedDocument ? `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(document.id)}/file` : '',
    categoryChangeUrl: isV3UploadedDocument ? `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(document.id)}/category` : '',
    receivedDateChangeUrl: isV3UploadedDocument ? `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(document.id)}/date-received` : '',
    statusTagClass: getGateway2DocumentStatusTagClass(document.status || 'Received')
  };
}

function normalizeV3DocumentType(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'procedural') return 'procedural';
  if (normalized === 'consultation') return 'consultation';
  if (normalized === 'plancontent') return 'planContent';
  if (normalized === 'planevidence') return 'planEvidence';
  return '';
}

function getV3DocumentTypeLabel(value) {
  const normalized = normalizeV3DocumentType(value);
  if (normalized === 'procedural') return 'Procedural';
  if (normalized === 'consultation') return 'Consultation';
  if (normalized === 'plancontent') return 'Plan content';
  if (normalized === 'planevidence') return 'Plan evidence';
  return 'Not provided';
}

function getDocumentSourceLabel(source, caseOfficer) {
  if (source !== 'backOffice') return 'GW2 submission';
  const name = typeof caseOfficer === 'string' ? caseOfficer.trim() : '';
  return name && name !== '-' ? name : 'Not assigned';
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildV3UploadedDocumentRows(documents) {
  return documents.map((doc) => {
    const downloadHref = `/projects/back-office/manage/documents/download/${encodeURIComponent(doc.filename)}`;
    const documentId = getV3UploadedDocumentId(doc);
    const viewHref = `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(documentId)}`;
    const removeHref = `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(documentId)}/remove-confirm`;
    const originalName = escapeHtml(doc.originalname);

    return {
      key: { text: 'Uploaded document' },
      value: { html: `<a class="govuk-hint" href="${downloadHref}">${originalName}</a>` },
      actions: {
        items: [
          {
            href: removeHref,
            text: 'Remove',
            visuallyHiddenText: doc.originalname
          },
          {
            href: viewHref,
            text: 'View'
          }
        ]
      }
    };
  });
}

function getV3UploadedDocumentId(doc) {
  return `v3-upload-${doc.filename}`;
}

function upsertV3UploadedDocumentInGateway2Documents(req, doc, category) {
  const documents = getGateway2Documents(req);
  const documentId = getV3UploadedDocumentId(doc);
  const uploadedAt = doc.uploadedAt || new Date().toISOString();
  const existingDocument = documents.find((document) => document.id === documentId);
  const uploadedDocument = {
    id: documentId,
    category,
    source: 'backOffice',
    title: 'Uploaded document',
    status: 'Received',
    receivedDate: doc.receivedDate || '',
    versions: [
      {
        versionNumber: 1,
        fileName: doc.originalname,
        uploadedAt,
        storedFilename: doc.filename
      }
    ]
  };

  if (existingDocument) {
    Object.assign(existingDocument, uploadedDocument);
  } else {
    documents.push(uploadedDocument);
  }

  req.session[GW2_DOCUMENTS_KEY] = documents;
}

function removeGateway2DocumentById(req, documentId) {
  const documents = getGateway2Documents(req);
  req.session[GW2_DOCUMENTS_KEY] = documents.filter((document) => document.id !== documentId);
}

function removeV3UploadedDocumentById(req, documentId) {
  if (!documentId) return false;

  const docsByCategory = getV3UploadedDocumentsByCategory(req);
  let removed = false;

  ['procedural', 'consultation', 'planContent', 'planEvidence'].forEach((category) => {
    docsByCategory[category] = docsByCategory[category].filter((doc) => {
      if (getV3UploadedDocumentId(doc) === documentId) {
        removed = true;
        return false;
      }

      return true;
    });
  });

  if (!removed) return false;

  req.session[GW2_V3_UPLOADED_DOCS_KEY] = docsByCategory;
  removeGateway2DocumentById(req, documentId);

  if (req.session[GW2_V3_REPLACE_DOCUMENT_ID_KEY] === documentId) {
    delete req.session[GW2_V3_REPLACE_DOCUMENT_ID_KEY];
  }

  return true;
}

function syncV3UploadedDocumentsToGateway2Documents(req) {
  const docsByCategory = getV3UploadedDocumentsByCategory(req);

  ['procedural', 'consultation', 'planContent', 'planEvidence'].forEach((category) => {
    docsByCategory[category].forEach((doc) => {
      upsertV3UploadedDocumentInGateway2Documents(req, doc, category);
    });
  });
}

function updateV3UploadedDocumentCategory(req, documentId, newCategory) {
  const normalizedCategory = normalizeV3DocumentType(newCategory);
  if (!documentId || !normalizedCategory) return false;

  const docsByCategory = getV3UploadedDocumentsByCategory(req);
  let matchingDocument = null;

  ['procedural', 'consultation', 'planContent', 'planEvidence'].forEach((category) => {
    docsByCategory[category] = docsByCategory[category].filter((doc) => {
      if (getV3UploadedDocumentId(doc) === documentId) {
        matchingDocument = doc;
        return false;
      }

      return true;
    });
  });

  if (!matchingDocument) return false;

  docsByCategory[normalizedCategory].push(matchingDocument);
  req.session[GW2_V3_UPLOADED_DOCS_KEY] = docsByCategory;
  upsertV3UploadedDocumentInGateway2Documents(req, matchingDocument, normalizedCategory);
  return true;
}

function updateV3UploadedDocumentReceivedDate(req, documentId, receivedDate) {
  if (!documentId) return false;

  const documents = getGateway2Documents(req);
  const existingDocument = documents.find((document) => document.id === documentId);
  if (existingDocument) {
    existingDocument.receivedDate = receivedDate || '';
    req.session[GW2_DOCUMENTS_KEY] = documents;
  }

  const docsByCategory = getV3UploadedDocumentsByCategory(req);
  let matchingDocument = null;
  let matchingCategory = '';

  ['procedural', 'consultation', 'planContent', 'planEvidence'].forEach((category) => {
    docsByCategory[category].forEach((doc) => {
      if (getV3UploadedDocumentId(doc) === documentId) {
        matchingDocument = doc;
        matchingCategory = category;
      }
    });
  });

  if (!matchingDocument || !matchingCategory) return !!existingDocument;

  matchingDocument.receivedDate = receivedDate || '';
  req.session[GW2_V3_UPLOADED_DOCS_KEY] = docsByCategory;
  upsertV3UploadedDocumentInGateway2Documents(req, matchingDocument, matchingCategory);
  return true;
}

function replaceV3UploadedDocumentFile(req, documentId, category) {
  const normalizedCategory = normalizeV3DocumentType(category);
  if (!documentId || !normalizedCategory) return null;

  const replacementBatch = getUploadedDocumentsFromFileData(req);
  if (replacementBatch.length === 0) return null;

  const docsByCategory = getV3UploadedDocumentsByCategory(req);
  let existingDocument = null;

  ['procedural', 'consultation', 'planContent', 'planEvidence'].forEach((storedCategory) => {
    docsByCategory[storedCategory] = docsByCategory[storedCategory].filter((doc) => {
      if (getV3UploadedDocumentId(doc) === documentId) {
        existingDocument = doc;
        return false;
      }

      return true;
    });
  });

  const replacementDocument = {
    ...replacementBatch[0],
    uploadedAt: new Date().toISOString(),
    receivedDate: existingDocument && existingDocument.receivedDate
      ? existingDocument.receivedDate
      : getV3ReceivedDate(req)
  };

  docsByCategory[normalizedCategory].push(replacementDocument);
  req.session[GW2_V3_UPLOADED_DOCS_KEY] = docsByCategory;
  removeGateway2DocumentById(req, documentId);
  upsertV3UploadedDocumentInGateway2Documents(req, replacementDocument, normalizedCategory);

  return getV3UploadedDocumentId(replacementDocument);
}

function getV3DefaultReceivedDate() {
  return DateTime.now().toFormat('d/M/yyyy');
}

function getV3ReceivedDate(req) {
  return req.session[GW2_V3_RECEIVED_DATE_KEY] || getV3DefaultReceivedDate();
}

function getV3DateInputValues(dateString) {
  const parsed = DateTime.fromFormat(dateString || '', 'd/M/yyyy');

  if (!parsed.isValid) {
    return { day: '', month: '', year: '' };
  }

  return {
    day: parsed.toFormat('d'),
    month: parsed.toFormat('M'),
    year: parsed.toFormat('yyyy')
  };
}

function getV3DateFromValues(day, month, year) {
  if (!day || !month || !year) return '';

  const parsed = DateTime.fromObject({
    day: Number(day),
    month: Number(month),
    year: Number(year)
  });

  return parsed.isValid ? parsed.toFormat('d/M/yyyy') : '';
}

function getV3UploadedDocumentsByCategory(req) {
  const initial = {
    procedural: [],
    consultation: [],
    planContent: [],
    planEvidence: []
  };

  if (!req.session[GW2_V3_UPLOADED_DOCS_KEY] || typeof req.session[GW2_V3_UPLOADED_DOCS_KEY] !== 'object') {
    req.session[GW2_V3_UPLOADED_DOCS_KEY] = initial;
    return req.session[GW2_V3_UPLOADED_DOCS_KEY];
  }

  const stored = req.session[GW2_V3_UPLOADED_DOCS_KEY];
  if (!Array.isArray(stored.procedural)) stored.procedural = [];
  if (!Array.isArray(stored.consultation)) stored.consultation = [];
  if (!Array.isArray(stored.planContent)) stored.planContent = [];
  if (!Array.isArray(stored.planEvidence)) stored.planEvidence = [];
  return stored;
}

function mergeV3UploadedDocuments(req, documentType) {
  const normalizedType = normalizeV3DocumentType(documentType);
  if (!normalizedType) return [];

  const docsByCategory = getV3UploadedDocumentsByCategory(req);
  const existingDocuments = docsByCategory[normalizedType];
  const currentBatch = getUploadedDocumentsFromFileData(req);
  const nowIso = new Date().toISOString();
  const receivedDate = getV3ReceivedDate(req);

  const merged = [...existingDocuments];
  currentBatch.forEach((doc) => {
    const existingIndex = merged.findIndex(
      (item) => item.filename === doc.filename || (item.originalname === doc.originalname && item.size === doc.size)
    );

    if (existingIndex === -1) {
      merged.push({
        ...doc,
        documentType: req.session[GW2_V3_SELECTED_DOCUMENT_KEY] || '',
        uploadedAt: nowIso,
        receivedDate
      });
    } else if (!merged[existingIndex].uploadedAt) {
      merged[existingIndex].uploadedAt = nowIso;
    } else if (!merged[existingIndex].receivedDate) {
      merged[existingIndex].receivedDate = receivedDate;
    }
  });

  docsByCategory[normalizedType] = merged;
  req.session[GW2_V3_UPLOADED_DOCS_KEY] = docsByCategory;
  merged.forEach((doc) => {
    upsertV3UploadedDocumentInGateway2Documents(req, doc, normalizedType);
  });

  return currentBatch;
}

function buildGateway2DocumentRows(documents, uploadedByCategory, notProvidedDocumentIds = []) {
  return documents.map((document) => ({
    ...buildGateway2DocumentForView(document),
    uploadedDocuments: uploadedByCategory[document.category]
      .filter((uploadedDocument) => uploadedDocument.documentType === document.id)
      .map((uploadedDocument) => ({
        ...uploadedDocument,
        receivedDateDisplay: formatDocumentDateForDisplay(uploadedDocument.receivedDate || uploadedDocument.uploadedAt)
      })),
    showSeedDocument: !notProvidedDocumentIds.includes(document.id),
    hasDocuments: !notProvidedDocumentIds.includes(document.id) || uploadedByCategory[document.category]
      .some((uploadedDocument) => uploadedDocument.documentType === document.id)
  }));
}

function getUploadedDocuments(req) {
  if (Array.isArray(req.session[WORKSHOP_DOCS_KEY])) {
    return req.session[WORKSHOP_DOCS_KEY];
  }

  if (req.session.data && Array.isArray(req.session.data[WORKSHOP_DOCS_KEY])) {
    req.session[WORKSHOP_DOCS_KEY] = req.session.data[WORKSHOP_DOCS_KEY];
    return req.session[WORKSHOP_DOCS_KEY];
  }

  return [];
}

function getIssueReportDocuments(req) {
  if (Array.isArray(req.session[ISSUE_REPORT_DOCS_KEY])) {
    return req.session[ISSUE_REPORT_DOCS_KEY];
  }

  if (req.session.data && Array.isArray(req.session.data[ISSUE_REPORT_DOCS_KEY])) {
    req.session[ISSUE_REPORT_DOCS_KEY] = req.session.data[ISSUE_REPORT_DOCS_KEY];
    return req.session[ISSUE_REPORT_DOCS_KEY];
  }

  return [];
}

function getGW3ReportDocuments(req) {
  if (Array.isArray(req.session.gw2v5ReportDocuments)) {
    return req.session.gw2v5ReportDocuments;
  }

  if (req.session.data && Array.isArray(req.session.data.gw2v5ReportDocuments)) {
    req.session.gw2v5ReportDocuments = req.session.data.gw2v5ReportDocuments;
    return req.session.gw2v5ReportDocuments;
  }

  return [];
}

function getUploadedDocumentsFromFileData(req) {
  let uploadedDocuments = [];

  if (req.session.data && req.session.data.fileData) {
    try {
      const fileData = typeof req.session.data.fileData === 'string'
        ? JSON.parse(req.session.data.fileData)
        : req.session.data.fileData;

      if (Array.isArray(fileData)) {
        uploadedDocuments = fileData.map((file) => {
          let size = 0;
          if (req.session.data.fileSizeMap && req.session.data.fileSizeMap[file.name]) {
            size = req.session.data.fileSizeMap[file.name];
          }

          return {
            originalname: file.name,
            filename: file.id,
            size
          };
        });
      }
    } catch (e) {
      uploadedDocuments = [];
    }
  }

  return uploadedDocuments;
}

function mergeWorkshopDocuments(req) {
  const existingDocuments = Array.isArray(req.session[WORKSHOP_DOCS_KEY])
    ? req.session[WORKSHOP_DOCS_KEY]
    : [];
  const currentBatch = getUploadedDocumentsFromFileData(req);
  const nowIso = new Date().toISOString();

  const merged = [...existingDocuments];
  currentBatch.forEach((doc) => {
    const existingIndex = merged.findIndex(
      (item) => item.filename === doc.filename || (item.originalname === doc.originalname && item.size === doc.size)
    );

    if (existingIndex === -1) {
      merged.push({
        ...doc,
        uploadedAt: nowIso
      });
    } else if (!merged[existingIndex].uploadedAt) {
      merged[existingIndex].uploadedAt = nowIso;
    }
  });

  req.session[WORKSHOP_DOCS_KEY] = merged;
  if (req.session.data) {
    req.session.data[WORKSHOP_DOCS_KEY] = merged;
  }

  return merged;
}

function mergeIssueReportDocuments(req) {
  const existingDocuments = Array.isArray(req.session[ISSUE_REPORT_DOCS_KEY])
    ? req.session[ISSUE_REPORT_DOCS_KEY]
    : [];
  const currentBatch = getUploadedDocumentsFromFileData(req);
  const nowIso = new Date().toISOString();

  const merged = [...existingDocuments];
  currentBatch.forEach((doc) => {
    const existingIndex = merged.findIndex(
      (item) => item.filename === doc.filename || (item.originalname === doc.originalname && item.size === doc.size)
    );

    if (existingIndex === -1) {
      merged.push({
        ...doc,
        uploadedAt: nowIso
      });
    } else if (!merged[existingIndex].uploadedAt) {
      merged[existingIndex].uploadedAt = nowIso;
    }
  });

  req.session[ISSUE_REPORT_DOCS_KEY] = merged;
  if (req.session.data) {
    req.session.data[ISSUE_REPORT_DOCS_KEY] = merged;
  }

  return merged;
}

function parseFileData(req) {
  if (!(req.session.data && req.session.data.fileData)) return [];
  try {
    const fileData = typeof req.session.data.fileData === 'string'
      ? JSON.parse(req.session.data.fileData)
      : req.session.data.fileData;
    return Array.isArray(fileData) ? fileData : [];
  } catch (e) {
    return [];
  }
}

function removeIssueReportDocumentByFilename(req, filename) {
  if (!filename) return;

  const existingDocuments = Array.isArray(req.session[ISSUE_REPORT_DOCS_KEY])
    ? req.session[ISSUE_REPORT_DOCS_KEY]
    : [];
  const updatedDocuments = existingDocuments.filter((doc) => doc.filename !== filename);
  req.session[ISSUE_REPORT_DOCS_KEY] = updatedDocuments;
  if (updatedDocuments.length === 0) {
    req.session.gw2v5ReportIssued = false;
  }

  if (req.session.data) {
    req.session.data[ISSUE_REPORT_DOCS_KEY] = updatedDocuments;

    const fileData = parseFileData(req);
    const updatedFileData = fileData.filter((file) => file.id !== filename);
    req.session.data.fileData = updatedFileData;
  }
}

function removeWorkshopDocumentByFilename(req, filename) {
  if (!filename) return;

  const existingDocuments = Array.isArray(req.session[WORKSHOP_DOCS_KEY])
    ? req.session[WORKSHOP_DOCS_KEY]
    : [];
  const updatedDocuments = existingDocuments.filter((doc) => doc.filename !== filename);
  req.session[WORKSHOP_DOCS_KEY] = updatedDocuments;

  if (req.session.data) {
    req.session.data[WORKSHOP_DOCS_KEY] = updatedDocuments;

    const fileData = parseFileData(req);
    const updatedFileData = fileData.filter((file) => file.id !== filename);
    req.session.data.fileData = updatedFileData;
  }
}

function findIssueReportDocumentByFilename(req, filename) {
  if (!filename) return null;

  const storedDocuments = Array.isArray(req.session[ISSUE_REPORT_DOCS_KEY])
    ? req.session[ISSUE_REPORT_DOCS_KEY]
    : [];
  const storedMatch = storedDocuments.find((doc) => doc.filename === filename);
  if (storedMatch) return storedMatch;

  const currentBatch = getUploadedDocumentsFromFileData(req);
  return currentBatch.find((doc) => doc.filename === filename) || null;
}

function findWorkshopDocumentByFilename(req, filename) {
  if (!filename) return null;

  const storedDocuments = Array.isArray(req.session[WORKSHOP_DOCS_KEY])
    ? req.session[WORKSHOP_DOCS_KEY]
    : [];
  const storedMatch = storedDocuments.find((doc) => doc.filename === filename);
  if (storedMatch) return storedMatch;

  const currentBatch = getUploadedDocumentsFromFileData(req);
  return currentBatch.find((doc) => doc.filename === filename) || null;
}

function hasProceduralAndConsultationDocuments(req) {
  const proceduralDocs = Array.isArray(req.session.gw2v5ProceduralDocuments)
    ? req.session.gw2v5ProceduralDocuments
    : null;
  const consultationDocs = Array.isArray(req.session.gw2v5ConsultationDocuments)
    ? req.session.gw2v5ConsultationDocuments
    : null;

  if (proceduralDocs && consultationDocs) {
    return proceduralDocs.length > 0 && consultationDocs.length > 0;
  }

  // v4 template currently includes both sections with seeded document rows.
  return true;
}

function getGateway2Status(req, workshopDocuments) {
  const state = req.session.gw2v5StatusState || 'none';

  if (state === 'gw3-submission' || req.session.gw2v5ReportIssued) {
    return {
      text: 'GW3 pending',
      classes: 'govuk-tag--yellow'
    };
  }

  if (state === 'workshop-confirmed') {
    return {
      text: 'GW2 workshop confirmed',
      classes: 'govuk-tag--turquoise'
    };
  }

  if (state === 'submission-received') {
    return {
      text: 'GW2 received',
      classes: 'govuk-tag--turquoise'
    };
  }

  if (state === 'none') {
    return {
      text: 'GW2 pending',
      classes: 'govuk-tag--yellow'
    };
  }

  if (workshopDocuments.length > 0) {
    return {
      text: 'GW2 received',
      classes: 'govuk-tag--yellow'
    };
  }

  if (hasProceduralAndConsultationDocuments(req)) {
    return {
      text: 'GW2 received',
      classes: 'govuk-tag--turquoise'
    };
  }

  return {
    text: null,
    classes: null
  };
}

function buildGateway2ViewModel(req, notificationMessage = '') {
  const workshopDocuments = getUploadedDocuments(req);
  const workshopDocumentsForDisplay = workshopDocuments.map((doc) => ({
    ...doc,
    uploadedAtDisplay: formatTimestampForDisplay(doc.uploadedAt)
  }));
  const issueReportDocuments = getIssueReportDocuments(req);
  const gateway2Documents = getGateway2Documents(req);
  const gw3ReportDocuments = getGW3ReportDocuments(req);
  const gateway2Status = getGateway2Status(req, workshopDocuments);
  const hearings = Array.isArray(req.session.hearings) ? req.session.hearings : [];
  const currentState = req.session.gw2v5StatusState || 'none';
  const showGateway2Documents = ['submission-received', 'workshop-confirmed', 'gw3-submission'].includes(currentState);

  const pageState = {
    hasWorkshopDocuments: workshopDocuments.length > 0,
    hasIssueReportDocuments: issueReportDocuments.length > 0,
    hasHearings: hearings.length > 0,
    reportIssued: !!req.session.gw2v5ReportIssued,
    statusText: gateway2Status.text,
    statusClasses: gateway2Status.classes
  };
  const assessorContacts = (req.session.gw2v6AssessorContacts || []).map((contact) => ({
    ...contact,
    dateAppointedDisplay: formatAssessorDateForDisplay(contact.dateAppointed)
  }));
footerLinks: [
  {
    text: 'GW2 pending',
    href: '/projects/back-office/manage/GW2/v5/set-status?state=none&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
  },
  {
    text: 'GW2 received',
    href: '/projects/back-office/manage/GW2/v5/set-status?state=submission-received&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
  },
  {
    text: 'GW2 workshop confirmed',
    href: '/projects/back-office/manage/GW2/v5/set-status?state=workshop-confirmed&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
  },
  {
    text: 'GW3 pending',
    href: '/projects/back-office/manage/GW2/v5/set-status?state=gw3-submission&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
  }
]
  return {
    caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
    planTitle: req.session.data?.planTitle || req.session.planTitle || '',
    notificationMessage,
    gateway2EstimatedDate: formatDateForDisplay(req.session.gateway2EstimatedDate),
    gateway2ActualDate: formatDateForDisplay(req.session.gateway2ActualDate),
    gateway2ValidDate: formatDateForDisplay(req.session.gateway2ValidDate),
    gateway2AssessorName: req.session.gateway2AssessorName || 'Not provided',
    gateway2AssessorAppointmentDate: formatDateForDisplay(req.session.gateway2AssessorAppointmentDate),
    examinationWebsite: req.session.examinationWebsite || '-',
    assessorContacts,
    gateway2ReportIssuedDate: formatDateForDisplay(req.session.gateway2ReportIssuedDate),
    gateway2ReportPublishedDate: formatDateForDisplay(req.session.gateway2ReportPublishedDate),
    hearings,
    uploadedDocuments: workshopDocumentsForDisplay,
    issueReportDocuments,
    pageState,
    headerStatusText: gateway2Status.text,
    headerStatusClasses: gateway2Status.classes,
    workshopDocumentsSummary: {
      count: workshopDocuments.length,
      hasDocuments: workshopDocuments.length > 0,
      latestUploadedAtDisplay: workshopDocuments.length > 0 ? formatTimestampForDisplay(workshopDocuments[workshopDocuments.length - 1].uploadedAt) : null
    },
    gateway2DocumentsSummary: {
      count: showGateway2Documents ? gateway2Documents.length : 0,
      hasDocuments: showGateway2Documents && gateway2Documents.length > 0
    },
    issueReportSummary: {
      count: issueReportDocuments.length,
      hasDocuments: issueReportDocuments.length > 0,
      latestUploadedAtDisplay: issueReportDocuments.length > 0 ? formatTimestampForDisplay(issueReportDocuments[issueReportDocuments.length - 1].uploadedAt) : null
    },
    footerLinks: [
      {
        text: 'GW2 pending',
        href: '/projects/back-office/manage/GW2/v5/set-status?state=none&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
      },
      {
        text: 'GW2 received',
        href: '/projects/back-office/manage/GW2/v5/set-status?state=submission-received&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
      },
      {
        text: 'GW2 workshop confirmed',
        href: '/projects/back-office/manage/GW2/v5/set-status?state=workshop-confirmed&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
      },
      {
        text: 'GW3 pending',
        href: '/projects/back-office/manage/GW2/v5/set-status?state=gw3-submission&returnUrl=/projects/back-office/manage/GW2/v5/gateway-2'
      }
    ],
    gw3ReportSummary: {
      count: gw3ReportDocuments.length,
      hasDocuments: gw3ReportDocuments.length > 0
    },
    currentState
  };
}

router.use((req, res, next) => {
  res.locals.basePath = req.baseUrl || '';
  res.locals.caseRef = req.session.data?.currentCaseRef || req.session.currentCaseRef || '';
  next();
});

router.get('/gateway-2-date/:dateField', (req, res) => {
  const field = GW2_DATE_FIELDS[req.params.dateField];
  if (!field) return res.sendStatus(404);

  res.render('projects/back-office/manage/GW2/v5/gateway-2-date', {
    dateField: req.params.dateField,
    dateTitle: field.title,
    dateLabel: field.label,
    dateParts: getGateway2DateInputValues(req.session[field.sessionKey]),
    returnUrl: req.query.returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2'
  });
});

router.post('/gateway-2-date/:dateField', (req, res) => {
  const field = GW2_DATE_FIELDS[req.params.dateField];
  if (!field) return res.sendStatus(404);

  const day = String(req.body['date-day'] || '').trim();
  const month = String(req.body['date-month'] || '').trim();
  const year = String(req.body['date-year'] || '').trim();
  const returnUrl = req.body.returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2';
  const error = getGateway2DateValidationError(day, month, year, field.label, field.blankDateArticle);
  if (error) {
    return res.status(400).render('projects/back-office/manage/GW2/v5/gateway-2-date', {
      dateField: req.params.dateField,
      dateTitle: field.title,
      dateLabel: field.label,
      dateParts: { day, month, year },
      returnUrl,
      error: field.errorMessage || error
    });
  }

  const date = DateTime.fromFormat(`${day}/${month}/${year}`, 'd/M/yyyy', { locale: 'en-GB' });
  req.session[field.sessionKey] = date.toFormat('d/M/yyyy');
  if (req.params.dateField === 'report-published') {
    req.session.notificationMessage = 'GW2 report publication date saved';
  }
  req.session.save(() => res.redirect(returnUrl));
});

router.get('/gateway-2-assessor-name', (req, res) => {
  res.render('projects/back-office/manage/GW2/v5/gateway-2-assessor-name', {
    gateway2AssessorName: req.session.gateway2AssessorName || '',
    returnUrl: req.query.returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2'
  });
});

router.post('/gateway-2-assessor-name', (req, res) => {
  const gateway2AssessorName = String(req.body['gateway-2-assessor-name'] || '').trim();
  const returnUrl = req.body.returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2';
  if (!gateway2AssessorName) {
    return res.status(400).render('projects/back-office/manage/GW2/v5/gateway-2-assessor-name', {
      gateway2AssessorName,
      returnUrl,
      error: "Select the assessor's name"
    });
  }

  req.session.gateway2AssessorName = gateway2AssessorName;
  req.session.save(() => res.redirect(returnUrl));
});

function syncOverviewAssessor(req, returnUrl) {
  if (returnUrl !== '/projects/back-office/manage/overview/v2/index') return;
  const first = req.session.gw2v6AssessorContacts?.[0];
  req.session.gateway2AssessorName = first?.fullName || first?.name || [first?.firstName, first?.lastName].filter(Boolean).join(' ') || '-';
}

router.get('/additional-contact', (req, res) => {
  const editIndex = req.query.edit;
  const from = req.query.from;
  const contacts = Array.isArray(req.session.gw2v6AssessorContacts) ? req.session.gw2v6AssessorContacts : [];
  if (editIndex !== undefined && editIndex !== '' && (!/^(0|[1-9]\d*)$/.test(editIndex) || !contacts[Number(editIndex)])) return res.status(400).send('Invalid assessor');
  let contact = {};
  if (editIndex !== undefined && editIndex !== '' && contacts[Number(editIndex)]) contact = contacts[Number(editIndex)];
  else if (from === 'notification' && req.session.gw2v6PendingNotification) contact = req.session.gw2v6PendingNotification;
  const returnUrl = req.query.returnUrl || '';
  const notificationUrl = '/projects/back-office/manage/GW2/v5/assessor-notification' + (returnUrl ? `?returnUrl=${encodeURIComponent(returnUrl)}` : '');
  const cancelUrl = (from === 'notification' && (!editIndex || editIndex === ''))
    ? notificationUrl
    : returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2';
  res.render('projects/back-office/manage/GW2/v5/additional-contact', {
    contact,
    editIndex: editIndex !== undefined ? editIndex : '',
    from: from || '',
    returnUrl,
    cancelUrl,
    backUrl: cancelUrl
  });
});

router.post('/additional-contact', (req, res) => {
  const { fullName, editIndex, from } = req.body;
  const returnUrl = req.body.returnUrl || '';
  const notificationUrl = '/projects/back-office/manage/GW2/v5/assessor-notification' + (returnUrl ? `?returnUrl=${encodeURIComponent(returnUrl)}` : '');
  const cancelUrl = (from === 'notification' && (!editIndex || editIndex === ''))
    ? notificationUrl
    : returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2';
  if (!String(fullName || '').trim()) {
    return res.render('projects/back-office/manage/GW2/v5/additional-contact', {
      contact: { fullName: fullName || '' },
      editIndex: editIndex || '',
      from: from || '',
      returnUrl,
      cancelUrl,
      backUrl: cancelUrl,
      error: "Select the assessor's name"
    });
  }
  const contacts = Array.isArray(req.session.gw2v6AssessorContacts) ? req.session.gw2v6AssessorContacts : [];
  const index = editIndex !== undefined && editIndex !== '' ? Number(editIndex) : '';
  if (index !== '') {
    if (!/^(0|[1-9]\d*)$/.test(editIndex) || !contacts[index]) return res.status(400).send('Invalid assessor');
    contacts[index] = { ...contacts[index], fullName };
    req.session.gw2v6AssessorContacts = contacts;
    syncOverviewAssessor(req, returnUrl);
    return res.redirect(returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2');
  }
  if (from === 'notification' && req.session.gw2v6PendingNotification) {
    req.session.gw2v6PendingNotification.fullName = fullName;
    if (contacts.length > 0) {
      contacts[contacts.length - 1].fullName = fullName;
      req.session.gw2v6AssessorContacts = contacts;
    }
    return res.redirect(notificationUrl);
  }
  const newContact = { fullName, dateAppointed: DateTime.now().toISODate() };
  contacts.push(newContact);
  req.session.gw2v6AssessorContacts = contacts;
  req.session.gw2v6PendingNotification = newContact;
  res.redirect(notificationUrl);
});

router.get('/date-appointed', (req, res) => {
  const pending = req.session.gw2v6PendingNotification;
  const editIndex = req.query.edit;
  const from = req.query.from;
  const existing = editIndex !== undefined && editIndex !== '' && req.session.gw2v6AssessorContacts?.[Number(editIndex)];
  const dateAppointed = existing?.dateAppointed || pending?.dateAppointed || DateTime.now().toISODate();
  const [year, month, day] = dateAppointed.split('-');
  const cancelUrl = (editIndex !== undefined && editIndex !== '')
    ? '/projects/back-office/manage/GW2/v5/gateway-2'
    : '/projects/back-office/manage/GW2/v5/assessor-notification';
  res.render('projects/back-office/manage/GW2/v5/date-appointed', {
    editIndex: editIndex !== undefined ? editIndex : '',
    from: from || '',
    cancelUrl,
    backUrl: cancelUrl,
    day,
    month,
    year
  });
});

router.post('/date-appointed', (req, res) => {
  const day = String(req.body.day || '').trim();
  const month = String(req.body.month || '').trim();
  const year = String(req.body.year || '').trim();
  const { editIndex, from } = req.body;
  const date = DateTime.fromObject({ day: Number(day), month: Number(month), year: Number(year) });
  const error = getGateway2DateValidationError(day, month, year, 'date appointed');
  const cancelUrl = (editIndex !== undefined && editIndex !== '')
    ? '/projects/back-office/manage/GW2/v5/gateway-2'
    : '/projects/back-office/manage/GW2/v5/assessor-notification';
  if (error) {
    return res.render('projects/back-office/manage/GW2/v5/date-appointed', {
      editIndex: editIndex || '',
      from: from || '',
      cancelUrl,
      backUrl: cancelUrl,
      day: day || '',
      month: month || '',
      year: year || '',
      error
    });
  }

  const contacts = Array.isArray(req.session.gw2v6AssessorContacts) ? req.session.gw2v6AssessorContacts : [];
  const index = editIndex !== undefined && editIndex !== '' ? Number(editIndex) : '';
  if (index !== '') {
    if (contacts[index]) contacts[index].dateAppointed = date.toISODate();
    req.session.gw2v6AssessorContacts = contacts;
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2');
  }
  if (req.session.gw2v6PendingNotification) {
    req.session.gw2v6PendingNotification.dateAppointed = date.toISODate();
    if (contacts.length > 0) contacts[contacts.length - 1].dateAppointed = date.toISODate();
    req.session.gw2v6AssessorContacts = contacts;
  }
  res.redirect('/projects/back-office/manage/GW2/v5/assessor-notification');
});

router.get('/assessor-notification', (req, res) => {
  const contact = req.session.gw2v6PendingNotification;
  res.render('projects/back-office/manage/GW2/v5/assessor-notification', {
    contact: contact && { ...contact, dateAppointedDisplay: formatAssessorDateForDisplay(contact.dateAppointed) },
    returnUrl: req.query.returnUrl || ''
  });
});

router.post('/assessor-notification', (req, res) => {
  const contact = req.session.gw2v6PendingNotification;
  if (contact) {
    const assessorName = contact.fullName || contact.name || [contact.firstName, contact.lastName].filter(Boolean).join(' ');
    req.session.gw2v6NotificationMessage = `${assessorName} appointed as a GW2 assessor for this plan.`;
    delete req.session.gw2v6PendingNotification;
  }
  const returnUrl = req.body.returnUrl || '';
  syncOverviewAssessor(req, returnUrl);
  req.session.save(() => res.redirect(returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2'));
});

router.get('/remove-assessor', (req, res) => {
  const editIndex = Number(req.query.edit);
  if (!/^(0|[1-9]\d*)$/.test(String(req.query.edit)) || !req.session.gw2v6AssessorContacts?.[editIndex]) return res.status(400).send('Invalid assessor');
  res.render('projects/back-office/manage/GW2/v5/remove-assessor', {
    contact: req.session.gw2v6AssessorContacts && req.session.gw2v6AssessorContacts[editIndex],
    editIndex: req.query.edit,
    returnUrl: req.query.returnUrl || ''
  });
});

router.post('/remove-assessor', (req, res) => {
  const editIndex = Number(req.body.editIndex);
  if (!/^(0|[1-9]\d*)$/.test(String(req.body.editIndex)) || !req.session.gw2v6AssessorContacts?.[editIndex]) return res.status(400).send('Invalid assessor');
  const assessorName = req.session.gw2v6AssessorContacts[editIndex].fullName || req.session.gw2v6AssessorContacts[editIndex].name || [req.session.gw2v6AssessorContacts[editIndex].firstName, req.session.gw2v6AssessorContacts[editIndex].lastName].filter(Boolean).join(' ');
  req.session.gw2v6AssessorContacts.splice(editIndex, 1);
  req.session.gw2v6NotificationMessage = `${assessorName} removed as a GW2 assessor.`;
  const returnUrl = req.body.returnUrl || '';
  syncOverviewAssessor(req, returnUrl);
  req.session.save(() => res.redirect(returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2'));
});

router.get('/gateway-2-alt', (req, res) => {
  let notificationMessage = req.session.gw2v6NotificationMessage || req.session.notificationMessage || '';
  if (req.query.issueReportSubmitted === '1') notificationMessage = ISSUE_REPORT_SUCCESS_MESSAGE;
  delete req.session.notificationMessage;
  delete req.session.gw2v6NotificationMessage;

  res.render('projects/back-office/manage/GW2/v5/gateway-2-alt', buildGateway2ViewModel(req, notificationMessage));
});

router.get('/gateway-2', (req, res) => {
  let notificationMessage = req.session.gw2v6NotificationMessage || req.session.notificationMessage || '';
  if (req.query.issueReportSubmitted === '1') {
    notificationMessage = ISSUE_REPORT_SUCCESS_MESSAGE;
  }
  delete req.session.notificationMessage;
  delete req.session.gw2v6NotificationMessage;

  res.render('projects/back-office/manage/GW2/v5/gateway-2', buildGateway2ViewModel(req, notificationMessage));
});

router.get(['/examination-website', '/examination-website.html'], (req, res) => {
  const returnUrl = req.query.returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2';
  res.render('projects/back-office/manage/GW2/v5/examination-website', {
    examinationWebsite: (req.session.examinationWebsite && req.session.examinationWebsite !== '-')
      ? req.session.examinationWebsite
      : returnUrl === GW2_DOCUMENTS_URL ? EXAMPLE_EVIDENCE_LIBRARY : '',
    returnUrl
  });
});

router.post('/examination-website', (req, res) => {
  const enteredWebsite = String(req.body['examination-website'] || '').trim();
  const examinationWebsite = normalizeExaminationWebsite(enteredWebsite);
  const returnUrl = req.body.returnUrl || '/projects/back-office/manage/GW2/v5/gateway-2';
  const error = !enteredWebsite
    ? 'Enter a valid link'
    : !examinationWebsite
      ? 'Enter a valid link'
      : '';

  if (error) {
    return res.status(400).render('projects/back-office/manage/GW2/v5/examination-website', {
      examinationWebsite: enteredWebsite,
      returnUrl,
      error
    });
  }

  req.session.examinationWebsite = examinationWebsite || '-';
  if (returnUrl === GW2_DOCUMENTS_URL) {
    req.session.gateway2DocumentsNotificationMessage = 'Evidence library link updated.';
  } else {
    req.session.notificationMessage = 'Evidence library link updated.';
  }
  req.session.save(() => res.redirect(returnUrl));
});

router.get('/gateway-2-documents', (req, res) => {
  syncV3UploadedDocumentsToGateway2Documents(req);
  if (!req.session.submissionDate) {
    req.session.submissionDate = '15/04/2026';
  }
  const allDocuments = getGateway2Documents(req);
  const documents = allDocuments.filter((document) => !document.id.startsWith('v3-upload-'));
  const uploadedByCategory = getV3UploadedDocumentsByCategory(req);
  const notificationMessage = req.session.gateway2DocumentsNotificationMessage || '';
  delete req.session.gateway2DocumentsNotificationMessage;
  const examinationWebsite = req.session.examinationWebsite && req.session.examinationWebsite !== '-'
    ? req.session.examinationWebsite
    : '';
  const notProvidedDocumentIds = req.session[GW2_CONSULTATION_NOT_PROVIDED_KEY]
    ? ['notice-of-intention', 'scoping-consultation-documents', 'scoping-feedback-summary']
    : [];

  res.render('projects/back-office/manage/GW2/v5/gateway-2-documents', {
    caseRef: req.session.currentCaseRef || '',
    submissionDate: formatDateForDisplay(req.session.submissionDate),
    serviceName: 'Manage a local plan',
    notificationMessage,
    examinationWebsite,
    exampleEvidenceLibrary: EXAMPLE_EVIDENCE_LIBRARY,
    examinationWebsiteHref: normalizeExaminationWebsite(examinationWebsite),
    proceduralDocuments: documents.filter((doc) => doc.category === 'procedural'),
    consultationDocuments: documents.filter((doc) => doc.category === 'consultation'),
    planContentDocuments: documents.filter((doc) => doc.category === 'planContent'),
    planEvidenceDocuments: documents.filter((doc) => doc.category === 'planEvidence'),
    proceduralDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'procedural'), uploadedByCategory, notProvidedDocumentIds),
    consultationDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'consultation'), uploadedByCategory, notProvidedDocumentIds),
    planContentDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'planContent'), uploadedByCategory, notProvidedDocumentIds),
    planEvidenceDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'planEvidence'), uploadedByCategory, notProvidedDocumentIds),
    proceduralUploadedDocuments: uploadedByCategory.procedural,
    consultationUploadedDocuments: uploadedByCategory.consultation,
    planContentUploadedDocuments: uploadedByCategory.planContent,
    planEvidenceUploadedDocuments: uploadedByCategory.planEvidence,
    proceduralUploadedDocumentRows: buildV3UploadedDocumentRows(uploadedByCategory.procedural),
    consultationUploadedDocumentRows: buildV3UploadedDocumentRows(uploadedByCategory.consultation),
    planContentUploadedDocumentRows: buildV3UploadedDocumentRows(uploadedByCategory.planContent),
    planEvidenceUploadedDocumentRows: buildV3UploadedDocumentRows(uploadedByCategory.planEvidence),
    consultationDocumentsNotProvided: !!req.session[GW2_CONSULTATION_NOT_PROVIDED_KEY]
  });
});

router.get('/gateway-2-documents-new', (req, res) => {
  syncV3UploadedDocumentsToGateway2Documents(req);
  if (!req.session.submissionDate) {
    req.session.submissionDate = '15/04/2026';
  }
  const allDocuments = getGateway2Documents(req);
  const documents = allDocuments.filter((document) => !document.id.startsWith('v3-upload-'));
  const uploadedByCategory = getV3UploadedDocumentsByCategory(req);
  const notificationMessage = req.session.gateway2DocumentsNotificationMessage || '';
  delete req.session.gateway2DocumentsNotificationMessage;
  const notProvidedDocumentIds = req.session[GW2_CONSULTATION_NOT_PROVIDED_KEY]
    ? ['notice-of-intention', 'scoping-consultation-documents', 'scoping-feedback-summary']
    : [];

  res.render('projects/back-office/manage/GW2/v5/gateway-2-documents-new', {
    caseRef: req.session.currentCaseRef || '',
    submissionDate: formatDateForDisplay(req.session.submissionDate),
    serviceName: 'Manage a local plan',
    notificationMessage,
    proceduralDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'procedural'), uploadedByCategory, notProvidedDocumentIds),
    consultationDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'consultation'), uploadedByCategory, notProvidedDocumentIds),
    planContentDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'planContent'), uploadedByCategory, notProvidedDocumentIds),
    planEvidenceDocumentRows: buildGateway2DocumentRows(documents.filter((doc) => doc.category === 'planEvidence'), uploadedByCategory, notProvidedDocumentIds)
  });
});

router.get('/gateway-2-documents/set-consultation-not-provided', (req, res) => {
  req.session[GW2_CONSULTATION_NOT_PROVIDED_KEY] = true;
  res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
});

router.get('/document-type/:documentType', (req, res) => {
  const document = getGateway2DocumentById(req, req.params.documentType);
  if (!document) return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');

  const uploadedDocuments = getV3UploadedDocumentsByCategory(req)[document.category]
    .filter((uploadedDocument) => uploadedDocument.documentType === document.id);
  const managedDocuments = [
    {
      originalname: getLatestGateway2DocumentVersion(document).fileName,
      source: document.source || 'frontOffice',
      sourceLabel: getDocumentSourceLabel(document.source || 'frontOffice', req.session.caseOfficer),
      receivedDate: formatDocumentDateForDisplay(document.receivedDate || getLatestGateway2DocumentVersion(document).uploadedAt),
      fileHref: buildGateway2DocumentForView(document).latestFileHref
    },
    ...uploadedDocuments.map((uploadedDocument) => ({
      ...uploadedDocument,
      source: 'backOffice',
      sourceLabel: getDocumentSourceLabel('backOffice', req.session.caseOfficer),
      receivedDate: formatDocumentDateForDisplay(uploadedDocument.receivedDate || uploadedDocument.uploadedAt),
      fileHref: `/projects/back-office/manage/documents/download/${encodeURIComponent(uploadedDocument.filename)}`
    }))
  ];
  managedDocuments.forEach((managedDocument) => {
    if (managedDocument.source === 'backOffice' && managedDocument.filename) {
      managedDocument.removeHref = `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(getV3UploadedDocumentId(managedDocument))}/remove-confirm`;
    }
  });
  const notificationMessage = req.session.gateway2DocumentsNotificationMessage || '';
  delete req.session.gateway2DocumentsNotificationMessage;

  res.render('projects/back-office/manage/GW2/v5/document-management', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document: buildGateway2DocumentForView(document),
    uploadedDocuments,
    managedDocuments,
    addUrl: `/projects/back-office/manage/GW2/v5/document-type/${encodeURIComponent(document.id)}/add`,
    notificationMessage
  });
});

router.get('/document-type/:documentType/add', (req, res) => {
  const document = getGateway2DocumentById(req, req.params.documentType);
  if (!document) return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');

  req.session[GW2_V3_SELECTED_TYPE_KEY] = document.category;
  req.session[GW2_V3_SELECTED_DOCUMENT_KEY] = document.id;
  res.redirect('/projects/back-office/manage/GW2/v5/upload/v3/upload-bo');
});

router.get('/gateway-2-documents.html', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
});

router.get('/workshop-documents', (req, res) => {
  const managedDocuments = getUploadedDocuments(req).map((document) => ({
    ...document,
    source: 'backOffice',
    sourceLabel: getDocumentSourceLabel('backOffice', req.session.caseOfficer),
    receivedDate: formatTimestampForDisplay(document.uploadedAt),
    fileHref: `/projects/back-office/manage/documents/download/${encodeURIComponent(document.filename)}`,
    removeHref: `/projects/back-office/manage/GW2/v5/upload/v1/remove-confirm?filename=${encodeURIComponent(document.filename)}&returnTo=workshop-documents`
  }));
  const notificationMessage = req.session.gateway2DocumentsNotificationMessage || '';
  delete req.session.gateway2DocumentsNotificationMessage;

  res.render('projects/back-office/manage/GW2/v5/document-management', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document: { title: 'agenda', isWorkshop: true, isAgenda: true },
    managedDocuments,
    addUrl: '/projects/back-office/manage/GW2/v5/upload/v1/upload-bo?returnTo=workshop-documents',
    backUrl: '/projects/back-office/manage/GW2/v5/gateway-2',
    notificationMessage
  });
});

router.get('/gateway-2-report', (req, res) => {
  const managedDocuments = getIssueReportDocuments(req).map((document) => ({
    ...document,
    source: 'backOffice',
    sourceLabel: getDocumentSourceLabel('backOffice', req.session.caseOfficer),
    receivedDate: formatTimestampForDisplay(document.uploadedAt),
    fileHref: `/projects/back-office/manage/documents/download/${encodeURIComponent(document.filename)}`,
    removeHref: `/projects/back-office/manage/GW2/v5/upload/v2/remove-confirm?filename=${encodeURIComponent(document.filename)}&returnTo=gateway-2-report`
  }));
  let notificationMessage = req.session.gateway2DocumentsNotificationMessage || '';
  if (req.query.issueReportSubmitted === '1') notificationMessage = ISSUE_REPORT_SUCCESS_MESSAGE;
  delete req.session.gateway2DocumentsNotificationMessage;

  res.render('projects/back-office/manage/GW2/v5/document-management', {
    caseRef: req.session.data?.currentCaseRef || req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document: { title: 'report', isWorkshop: true, isReport: true },
    managedDocuments,
    addUrl: '/projects/back-office/manage/GW2/v5/upload/v2/upload-bo?returnTo=gateway-2-report',
    backUrl: '/projects/back-office/manage/GW2/v5/gateway-2',
    notificationMessage
  });
});

router.get('/document/:documentId', (req, res) => {
  syncV3UploadedDocumentsToGateway2Documents(req);
  const document = getGateway2DocumentById(req, req.params.documentId);

  if (!document) {
    req.session.notificationMessage = 'Document not found';
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
  }

  if (document.id && document.id.startsWith('v3-upload-')) {
    return res.redirect(`/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(document.id)}`);
  }

  const viewDocument = buildGateway2DocumentForView(document);
  const versions = (Array.isArray(document.versions) ? document.versions : [])
    .map((version) => ({
      ...version,
      uploadedAtDisplay: formatTimestampForDisplay(version.uploadedAt),
      fileHref: `/projects/back-office/manage/documents/download/${encodeURIComponent(version.storedFilename || version.fileName)}`
    }))
    .reverse();

  res.render('projects/back-office/manage/GW2/v5/document-detail', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document: viewDocument,
    versions
  });
});

router.get('/gateway-2.html', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/gateway-2');
});

router.get('/upload/v3/document-type', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
});

router.post('/upload/v3/document-type', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
});

router.get('/upload/v3/upload-bo', (req, res) => {
  const selectedType = normalizeV3DocumentType(req.session[GW2_V3_SELECTED_TYPE_KEY]);
  const selectedDocument = selectedType && req.session[GW2_V3_SELECTED_DOCUMENT_KEY]
    ? getGateway2DocumentById(req, req.session[GW2_V3_SELECTED_DOCUMENT_KEY])
    : null;
  if (!selectedType || !selectedDocument) return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');

  res.render('projects/back-office/manage/GW2/v5/upload/v3/upload-bo', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    selectedType,
    selectedTypeLabel: selectedDocument.title,
    selectedDocument,
    uploadedDocuments: getUploadedDocumentsFromFileData(req),
    uploadMissingError: req.query.uploadError === '1'
  });
});

router.post('/upload/v3/upload-bo', (req, res) => {
  const selectedType = normalizeV3DocumentType(req.session[GW2_V3_SELECTED_TYPE_KEY]);
  if (!selectedType || !req.session[GW2_V3_SELECTED_DOCUMENT_KEY]) return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');

  if (!getUploadedDocumentsFromFileData(req).length) {
    return res.redirect('/projects/back-office/manage/GW2/v5/upload/v3/upload-bo?uploadError=1');
  }

  req.session.save(() => {
    res.redirect('/projects/back-office/manage/GW2/v5/upload/v3/check-answers');
  });
});

router.get('/upload/v3/check-answers', (req, res) => {
  const selectedType = normalizeV3DocumentType(req.session[GW2_V3_SELECTED_TYPE_KEY]);
  const selectedDocument = selectedType && req.session[GW2_V3_SELECTED_DOCUMENT_KEY]
    ? getGateway2DocumentById(req, req.session[GW2_V3_SELECTED_DOCUMENT_KEY])
    : null;
  if (!selectedType || !selectedDocument) return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');

  const uploadedDocuments = getUploadedDocumentsFromFileData(req).map((doc) => ({
    ...doc,
    uploadedAtDisplay: formatTimestampForDisplay(new Date().toISOString())
  }));
  const selectedTypeLabel = selectedDocument.title;
  const uploadChangeUrl = '/projects/back-office/manage/GW2/v5/upload/v3/upload-bo';
  const checkAnswerRows = [{ key: { text: 'Document' }, value: { text: selectedDocument.title } }];

  const documentListHtml = uploadedDocuments
    .map((doc) => `<li><a class="govuk-link" href="/projects/back-office/manage/documents/download/${encodeURIComponent(doc.filename)}">${escapeHtml(doc.originalname)}</a></li>`)
    .join('');
  const documentListClass = uploadedDocuments.length > 1 ? ' govuk-list--bullet' : '';

  checkAnswerRows.push(
    {
      key: { text: 'Name' },
      value: { html: `<ul class="govuk-list${documentListClass}">${documentListHtml}</ul>` },
      actions: {
        items: [
          {
            href: uploadChangeUrl,
            text: 'Change',
            visuallyHiddenText: selectedDocument.title
          }
        ]
      }
    }
  );

  res.render('projects/back-office/manage/GW2/v5/upload/v3/check-answers', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    selectedType,
    selectedTypeLabel,
    selectedDocument,
    uploadedDocuments,
    checkAnswerRows,
    uploadChangeUrl
  });
});

router.get('/upload/v3/date-received', (req, res) => {
  const selectedType = normalizeV3DocumentType(req.session[GW2_V3_SELECTED_TYPE_KEY]);
  if (!selectedType) {
    return res.redirect('/projects/back-office/manage/GW2/v5/upload/v3/document-type');
  }

  const returnUrl = req.query.returnUrl || '/projects/back-office/manage/GW2/v5/upload/v3/check-answers';

  res.render('projects/back-office/manage/GW2/v5/upload/v3/date-received', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    returnUrl,
    receivedDateValues: getV3DateInputValues(getV3ReceivedDate(req))
  });
});

router.post('/upload/v3/date-received', (req, res) => {
  const returnUrl = req.body.returnUrl || '/projects/back-office/manage/GW2/v5/upload/v3/check-answers';
  const day = (req.body['received-day'] || '').trim();
  const month = (req.body['received-month'] || '').trim();
  const year = (req.body['received-year'] || '').trim();
  const receivedDate = getV3DateFromValues(day, month, year);

  if (receivedDate) {
    req.session[GW2_V3_RECEIVED_DATE_KEY] = receivedDate;
  } else {
    delete req.session[GW2_V3_RECEIVED_DATE_KEY];
  }

  req.session.save(() => {
    res.redirect(returnUrl);
  });
});

router.post('/upload/v3/check-answers', (req, res) => {
  const selectedType = normalizeV3DocumentType(req.session[GW2_V3_SELECTED_TYPE_KEY]);
  if (!selectedType) {
    return res.redirect('/projects/back-office/manage/GW2/v5/upload/v3/document-type');
  }

  const replacementDocumentId = req.session[GW2_V3_REPLACE_DOCUMENT_ID_KEY] || '';
  if (replacementDocumentId) {
    const newDocumentId = replaceV3UploadedDocumentFile(req, replacementDocumentId, selectedType);
    delete req.session[GW2_V3_REPLACE_DOCUMENT_ID_KEY];
    const lpaName = req.session.lpas && req.session.lpas.length ? req.session.lpas[0] : (req.session.lpaName || 'the relevant LPA');
    req.session.gateway2DocumentsNotificationMessage = `Document added to GW2 submission for ${lpaName}`;

    if (req.session.data) {
      delete req.session.data.fileData;
      delete req.session.data.fileSizeMap;
    }

    return req.session.save(() => {
      res.redirect(newDocumentId
        ? `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(newDocumentId)}`
        : `/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(replacementDocumentId)}`);
    });
  }

  const uploadedDocuments = getUploadedDocumentsFromFileData(req);
  mergeV3UploadedDocuments(req, selectedType);
  const safeCount = uploadedDocuments.length;
  req.session.gateway2DocumentsNotificationMessage = `${safeCount} document${safeCount === 1 ? '' : 's'} added to this plan.`;

  if (req.session.data) {
    delete req.session.data.fileData;
    delete req.session.data.fileSizeMap;
  }

  req.session.save(() => {
    res.redirect(`/projects/back-office/manage/GW2/v5/document-type/${encodeURIComponent(req.session[GW2_V3_SELECTED_DOCUMENT_KEY])}`);
  });
});

router.get('/upload/v3/document/:documentId/file', (req, res) => {
  syncV3UploadedDocumentsToGateway2Documents(req);
  const document = getGateway2DocumentById(req, req.params.documentId);

  if (!document || !document.id.startsWith('v3-upload-')) {
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
  }

  req.session[GW2_V3_REPLACE_DOCUMENT_ID_KEY] = document.id;
  req.session[GW2_V3_SELECTED_TYPE_KEY] = normalizeV3DocumentType(document.category);
  req.session[GW2_V3_RECEIVED_DATE_KEY] = document.receivedDate || getV3DefaultReceivedDate();

  if (req.session.data) {
    delete req.session.data.fileData;
    delete req.session.data.fileSizeMap;
  }

  req.session.save(() => {
    res.redirect('/projects/back-office/manage/GW2/v5/upload/v3/upload-bo');
  });
});

router.get('/upload/v3/document/:documentId', (req, res) => {
  syncV3UploadedDocumentsToGateway2Documents(req);
  const document = getGateway2DocumentById(req, req.params.documentId);

  if (!document || !document.id.startsWith('v3-upload-')) {
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
  }

  const viewDocument = buildGateway2DocumentForView(document);

  res.render('projects/back-office/manage/GW2/v5/upload/v3/document-detail', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document: viewDocument
  });
});

router.get('/upload/v3/document/:documentId/remove-confirm', (req, res) => {
  syncV3UploadedDocumentsToGateway2Documents(req);
  const document = getGateway2DocumentById(req, req.params.documentId);

  if (!document || !document.id.startsWith('v3-upload-')) {
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
  }

  const viewDocument = buildGateway2DocumentForView(document);

  res.render('projects/back-office/manage/GW2/v5/upload/v3/remove-confirm', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document: viewDocument
  });
});

router.post('/upload/v3/document/:documentId/remove-confirm', (req, res) => {
  const action = req.body.action || 'cancel';

  if (action === 'remove') {
    const uploadedDocument = getV3UploadedDocumentsByCategory(req)
      .consultation.concat(getV3UploadedDocumentsByCategory(req).procedural, getV3UploadedDocumentsByCategory(req).planContent, getV3UploadedDocumentsByCategory(req).planEvidence)
      .find((document) => getV3UploadedDocumentId(document) === req.params.documentId);
    removeV3UploadedDocumentById(req, req.params.documentId);
    req.session.gateway2DocumentsNotificationMessage = `${uploadedDocument.originalname} deleted.`;

    return req.session.save(() => {
      res.redirect(uploadedDocument && uploadedDocument.documentType
        ? `/projects/back-office/manage/GW2/v5/document-type/${encodeURIComponent(uploadedDocument.documentType)}`
        : '/projects/back-office/manage/GW2/v5/gateway-2-documents');
    });
  }

  req.session.save(() => {
    res.redirect(`/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(req.params.documentId)}`);
  });
});

router.get('/upload/v3/document/:documentId/category', (req, res) => {
  const document = getGateway2DocumentById(req, req.params.documentId);
  if (!document || !document.id.startsWith('v3-upload-')) {
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
  }

  res.render('projects/back-office/manage/GW2/v5/upload/v3/document-category', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document,
    selectedType: normalizeV3DocumentType(document.category),
    errorMessage: req.query.error === '1' ? 'Select a document category' : ''
  });
});

router.post('/upload/v3/document/:documentId/category', (req, res) => {
  const selectedType = normalizeV3DocumentType(req.body.documentType);
  if (!selectedType) {
    return res.redirect(`/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(req.params.documentId)}/category?error=1`);
  }

  updateV3UploadedDocumentCategory(req, req.params.documentId, selectedType);

  req.session.save(() => {
    res.redirect(`/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(req.params.documentId)}`);
  });
});

router.get('/upload/v3/document/:documentId/date-received', (req, res) => {
  const document = getGateway2DocumentById(req, req.params.documentId);
  if (!document || !document.id.startsWith('v3-upload-')) {
    return res.redirect('/projects/back-office/manage/GW2/v5/gateway-2-documents');
  }

  res.render('projects/back-office/manage/GW2/v5/upload/v3/document-date-received', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    document,
    receivedDateValues: getV3DateInputValues(document.receivedDate || getV3DefaultReceivedDate())
  });
});

router.post('/upload/v3/document/:documentId/date-received', (req, res) => {
  const day = (req.body['received-day'] || '').trim();
  const month = (req.body['received-month'] || '').trim();
  const year = (req.body['received-year'] || '').trim();
  const receivedDate = getV3DateFromValues(day, month, year);

  updateV3UploadedDocumentReceivedDate(req, req.params.documentId, receivedDate);

  req.session.save(() => {
    res.redirect(`/projects/back-office/manage/GW2/v5/upload/v3/document/${encodeURIComponent(req.params.documentId)}`);
  });
});

router.get('/upload/v1/upload-bo', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;

  res.render('projects/back-office/manage/GW2/v5/upload/v1/upload-bo', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    uploadedDocuments: getUploadedDocuments(req),
    uploadMissingError: req.query.uploadError === '1',
    returnTo,
    returnPath: getReturnPath(returnTo)
  });
});

router.get('/upload/v1/upload-bo.html', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/upload/v1/upload-bo');
});

router.post('/upload/v1/upload-bo', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const hasDocuments = getUploadedDocumentsFromFileData(req).length || getUploadedDocuments(req).length;

  req.session.save(() => {
    res.redirect(hasDocuments
      ? withReturnTo('/projects/back-office/manage/GW2/v5/upload/v1/check-answers', returnTo)
      : `${withReturnTo('/projects/back-office/manage/GW2/v5/upload/v1/upload-bo', returnTo)}&uploadError=1`);
  });
});

router.get('/upload/v1/check-answers', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const transientDocuments = getUploadedDocumentsFromFileData(req);
  const uploadedDocuments = transientDocuments.length > 0
    ? transientDocuments
    : getUploadedDocuments(req);

  res.render('projects/back-office/manage/GW2/v5/upload/v1/check-answers', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    uploadedDocuments,
    totalFiles: uploadedDocuments.length,
    returnTo
  });
});

router.get('/upload/v1/check-answers.html', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/upload/v1/check-answers');
});

router.get('/upload/v1/remove-confirm', (req, res) => {
  const filename = req.query.filename || '';
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const document = findWorkshopDocumentByFilename(req, filename);

  if (!filename || !document) {
    return res.redirect(getReturnPath(returnTo));
  }

  res.render('projects/back-office/manage/GW2/v5/upload/v1/remove-confirm', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    filename,
    returnTo,
    cancelUrl: getReturnPath(returnTo),
    documentName: document.originalname
  });
});

router.post('/upload/v1/remove-confirm', (req, res) => {
  const filename = req.body.filename || '';
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const action = req.body.action || 'cancel';

  if (action === 'remove') {
    const document = findWorkshopDocumentByFilename(req, filename);
    removeWorkshopDocumentByFilename(req, filename);
    if (document && returnTo === 'workshop-documents') {
      req.session.gateway2DocumentsNotificationMessage = `${document.originalname} deleted`;
    }
  }

  req.session.save(() => {
    res.redirect(getReturnPath(returnTo));
  });
});

router.get('/upload/v1/clear-uploads', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  if (req.session && req.session.data) {
    delete req.session.data.fileData;
    delete req.session.data.fileSizeMap;
    delete req.session.data[WORKSHOP_DOCS_KEY];
  }
  if (req.session) {
    delete req.session[WORKSHOP_DOCS_KEY];
  }

  req.session.save(() => {
    res.redirect(withReturnTo('/projects/back-office/manage/GW2/v5/upload/v1/upload-bo', returnTo));
  });
});

router.post('/upload/v1/check-answers', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  if (!req.session.data) req.session.data = {};
  const currentBatch = getUploadedDocumentsFromFileData(req);
  const confirmedDocuments = currentBatch.length ? currentBatch : getUploadedDocuments(req);
  mergeWorkshopDocuments(req);

  if (confirmedDocuments.length && (returnTo !== 'workshop-documents' || currentBatch.length)) {
    const names = confirmedDocuments.map(document => document.originalname).join(', ');
    const message = `${names} ${confirmedDocuments.length === 1 ? 'has' : 'have'} been added to this plan.`;
    if (returnTo === 'workshop-documents') {
      req.session.gateway2DocumentsNotificationMessage = message;
    } else {
      req.session.notificationMessage = message;
    }
  }

  delete req.session.data.fileData;
  delete req.session.data.fileSizeMap;

  req.session.save(() => {
    res.redirect(getReturnPath(returnTo));
  });
});

router.get('/upload/v2/upload-bo', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;

  res.render('projects/back-office/manage/GW2/v5/upload/v2/upload-bo', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a local plan',
    uploadedDocuments: getIssueReportDocuments(req),
    uploadMissingError: req.query.uploadError === '1',
    returnTo,
    returnPath: getReturnPath(returnTo)
  });
});

router.get('/upload/v2/upload-bo.html', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/upload/v2/upload-bo');
});

router.post('/upload/v2/upload-bo', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const hasDocuments = getUploadedDocumentsFromFileData(req).length || getIssueReportDocuments(req).length;

  req.session.save(() => {
    res.redirect(hasDocuments
      ? withReturnTo('/projects/back-office/manage/GW2/v5/upload/v2/check-answers', returnTo)
      : `${withReturnTo('/projects/back-office/manage/GW2/v5/upload/v2/upload-bo', returnTo)}&uploadError=1`);
  });
});

router.get('/upload/v2/check-answers', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const transientDocuments = getUploadedDocumentsFromFileData(req);
  const storedDocuments = getIssueReportDocuments(req);
  const uploadedDocumentsRaw = transientDocuments.length > 0
    ? transientDocuments.map((doc) => ({
      ...doc,
      uploadedAt: doc.uploadedAt || new Date().toISOString()
    }))
    : storedDocuments;

  const uploadedDocuments = uploadedDocumentsRaw.map((doc) => ({
    ...doc,
    uploadedAtDisplay: formatTimestampForDisplay(doc.uploadedAt)
  }));

  res.render('projects/back-office/manage/GW2/v5/upload/v2/check-answers', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a development plan',
    uploadedDocuments,
    totalFiles: uploadedDocuments.length,
    returnTo
  });
});

router.get('/upload/v2/check-answers.html', (req, res) => {
  res.redirect('/projects/back-office/manage/GW2/v5/upload/v2/check-answers');
});

router.get('/upload/v2/remove-confirm', (req, res) => {
  const filename = req.query.filename || '';
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const document = findIssueReportDocumentByFilename(req, filename);

  if (!filename || !document) {
    return res.redirect(getReturnPath(returnTo));
  }

  res.render('projects/back-office/manage/GW2/v5/upload/v2/remove-confirm', {
    caseRef: req.session.currentCaseRef || '',
    serviceName: 'Manage a development plan',
    filename,
    returnTo,
    cancelUrl: getReturnPath(returnTo),
    documentName: document.originalname
  });
});

router.post('/upload/v2/remove-confirm', (req, res) => {
  const filename = req.body.filename || '';
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  const action = req.body.action || 'cancel';

  if (action === 'remove') {
    const document = findIssueReportDocumentByFilename(req, filename);
    if (document) {
      removeIssueReportDocumentByFilename(req, filename);
      req.session.gateway2DocumentsNotificationMessage = `${document.originalname} deleted`;
    }
  }

  req.session.save(() => {
    res.redirect(getReturnPath(returnTo));
  });
});

router.get('/upload/v2/clear-uploads', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;

  if (req.session && req.session.data) {
    delete req.session.data.fileData;
    delete req.session.data.fileSizeMap;
    delete req.session.data[ISSUE_REPORT_DOCS_KEY];
  }
  if (req.session) {
    delete req.session[ISSUE_REPORT_DOCS_KEY];
    req.session.gw2v5ReportIssued = false;
  }

  req.session.save(() => {
    res.redirect(withReturnTo('/projects/back-office/manage/GW2/v5/upload/v2/upload-bo', returnTo));
  });
});

router.post('/upload/v2/check-answers', (req, res) => {
  const returnTo = getReturnTo(req);
  req.session.gw2v5UploadReturnTo = returnTo;
  if (!req.session.data) req.session.data = {};
  mergeIssueReportDocuments(req);
  req.session.gw2v5ReportIssued = true;
  delete req.session.data.fileData;
  delete req.session.data.fileSizeMap;

  req.session.save(() => {
    res.redirect(`${getReturnPath(returnTo)}?issueReportSubmitted=1`);
  });
});

router.use('/', require('./_add-workshop'));
router.use('/', require('./_cancel-workshop'));
router.use('/', require('./_set-status'));
module.exports = router;
