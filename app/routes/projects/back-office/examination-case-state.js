const EXAMINATION_CASE_FIELDS = [
  'planSoundness',
  'soundUnsound',
  'soundUnsoundDate',
  'adoptionDate',
  'approvedForCilDate',
  'planPauseDate',
  'planPauseReason',
  'planPauseEndDate',
  'planPauseActualEndDate',
  'planPauseDecision',
  'planPauseDecisionReason',
  'planPauseStatusState',
  'planPauseStatusBefore',
  'examinationV6PauseHistory',
  'examinationV6PauseDraft',
  'withdrawnDate',
  'withdrawalSupportingEvidence',
  'examinationV3StatusState'
];

const OVERVIEW_CONTACT_FIELDS = [
  'gateway2AssessorName', 'gateway3AssessorName',
  'gateway2AssessorAppointmentDate', 'gateway3AssessorAppointmentDate',
  'gw2v6AssessorContacts', 'gw3v5AssessorContacts',
  'examinationInspectors', 'qaInspectors',
  'examiningInspector1Name', 'examiningInspector2Name', 'examiningInspector3Name',
  'qaInspector1Name', 'qaInspector2Name', 'qaInspector3Name',
  'examiningInspectorAppointmentDate', 'qaInspectorAppointmentDate',
  'gateway3PoContact', 'examinationPoContact', 'examinationWebsite'
];

function saveExaminationCaseState(session) {
  const currentCase = session.cases?.find((item) => item.caseRef === session.currentCaseRef);
  if (!currentCase) return;

  currentCase.examinationOutcomeAndPause = {};
  EXAMINATION_CASE_FIELDS.forEach((field) => {
    if (session[field] !== undefined) {
      currentCase.examinationOutcomeAndPause[field] = structuredClone(session[field]);
    }
  });
  currentCase.overviewContactDetails = {};
  OVERVIEW_CONTACT_FIELDS.forEach((field) => {
    if (session[field] !== undefined) {
      currentCase.overviewContactDetails[field] = structuredClone(session[field]);
    }
  });
}

function restoreExaminationCaseState(session, caseRecord) {
  const savedState = caseRecord.examinationOutcomeAndPause || caseRecord;
  EXAMINATION_CASE_FIELDS.forEach((field) => {
    delete session[field];
    if (session.data) delete session.data[field];
    if (savedState[field] !== undefined) {
      session[field] = structuredClone(savedState[field]);
      if (session.data) session.data[field] = structuredClone(savedState[field]);
    }
  });
  const savedContacts = caseRecord.overviewContactDetails || caseRecord;
  OVERVIEW_CONTACT_FIELDS.forEach((field) => {
    delete session[field];
    if (session.data) delete session.data[field];
    if (savedContacts[field] !== undefined) {
      session[field] = structuredClone(savedContacts[field]);
    }
  });
  delete session.pendingExamInspectorIndex;
  delete session.pendingQaInspectorIndex;
  delete session.gw2v6PendingNotification;
  delete session.gw3v5PendingAssessor;
}

module.exports = { saveExaminationCaseState, restoreExaminationCaseState };
