const govukPrototypeKit = require('govuk-prototype-kit')
const router = govukPrototypeKit.requests.setupRouter()

router.get('/{*splat}', function(req, res, next){
  // Add return to task list
  res.locals['return'] = true

  next()
})

// Any document upload on the Gateway 2 task list moves the plan status
// shown on plan-details to "in progress", unless it has already moved
// further on (e.g. submitted, under review, action needed).
router.post('/{*splat}', function (req, res, next) {
  if (!req.session.data['status'] || req.session.data['status'] === 'ready') {
    req.session.data['status'] = 'in-progress'
  }

  next()
})

// -----------------------------------------------
// HELPERS
// -----------------------------------------------

function proceduralComplete(data) {
  return data['cover-letter-upload-complete'] &&
         data['timetable-upload-complete'] &&
         data['pid-upload-complete'] &&
         data['compliance-upload-complete'] &&
         data['soundness-upload-complete']
}

function consultationComplete(data) {
  return data['notice-of-intention-upload-complete'] &&
         data['scoping-full-upload-complete'] &&
         data['scoping-feedback-summary-upload-complete'] &&
         data['gateway1-upload-complete'] &&
         data['proposed-plan-full-upload-complete'] &&
         data['consultation-summary-upload-complete'] &&
         data['engagement-evidence-upload-complete']
}

function workshopComplete(data) {
  return data['workshop-venue-complete'] &&
         data['workshop-dates-complete']
}

// -----------------------------------------------
// APPLICATION DETAILS
// -----------------------------------------------

router.get('/application-details', function (req, res) {
  const data = req.session.data

  let completedCount = 0
  if (data['procedural-completed'] == 'true') completedCount++
  if (data['consultation-completed'] == 'true') completedCount++

  res.render('projects/front-office/gw2/v6test/application-details', {
    completedCount: completedCount
  })
})

// -----------------------------------------------
// PROCEDURAL DOCUMENTS
// -----------------------------------------------

// ---- Cover letter ----
router.post('/procedural-documents/cover-letter-upload', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  req.session.data['cover-letter-upload-complete'] = 'true'
  res.redirect('../application-details')
})

// ---- Timetable ----

router.post('/procedural-documents/timetable-upload', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  req.session.data['timetable-upload-complete'] = 'true'
  req.session.data['timetable-type-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/procedural-documents/pid-upload', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  req.session.data['pid-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/procedural-documents/compliance-upload', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  req.session.data['compliance-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/procedural-documents/soundness-upload', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  req.session.data['soundness-upload-complete'] = 'true'
  req.session.data['procedural-completed'] = 'true'
  res.redirect('../application-details')
})

// ---- PID ----
router.post('/procedural-documents/pid-type', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  if (req.session.data['pid-type'] !== 'file upload') {
    req.session.data['pid-link-complete'] = 'true'
  }
  res.redirect('../application-details')
})

// ---- Compliance ----
router.post('/procedural-documents/compliance-type', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  if (req.session.data['compliance-type'] !== 'file upload') {
    req.session.data['compliance-link-complete'] = 'true'
  }
  res.redirect('../application-details')
})

// ---- Soundness ----
router.post('/procedural-documents/soundness-type', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  if (req.session.data['soundness-type'] !== 'file upload') {
    req.session.data['soundness-link-complete'] = 'true'
    req.session.data['procedural-completed'] = 'true'
  }
  res.redirect('../application-details')
})

// Fallback for any procedural page not explicitly handled above
router.post('/procedural-documents/:page', function (req, res) {
  req.session.data['procedural-started'] = 'true'
  req.session.data[`${req.params.page}-complete`] = 'true'
  res.redirect('../application-details')
})

// -----------------------------------------------
// CONSULTATION DOCUMENTS
// -----------------------------------------------

router.post('/consultation-documents/notice-of-intention-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['notice-of-intention-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/consultation-documents/scoping-full-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['scoping-full-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/consultation-documents/scoping-feedback-summary-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['scoping-feedback-summary-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/consultation-documents/gateway1-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['gateway1-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/consultation-documents/proposed-plan-full-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['proposed-plan-full-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/consultation-documents/consultation-summary-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['consultation-summary-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/consultation-documents/engagement-evidence-upload', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data['engagement-evidence-upload-complete'] = 'true'
  req.session.data['consultation-completed'] = 'true'
  res.redirect('../application-details')
})

// Fallback for any consultation page not explicitly handled above
router.post('/consultation-documents/:page', function (req, res) {
  req.session.data['consultation-started'] = 'true'
  req.session.data[`${req.params.page}-complete`] = 'true'
  res.redirect('../application-details')
})

router.post('/supplementary-documents/evidence-base-upload', function (req, res) {
  req.session.data['evidence-base-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/supplementary-documents/draft-plan-upload', function (req, res) {
  req.session.data['draft-plan-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/supplementary-documents/environmental-assessment-upload', function (req, res) {
  req.session.data['environmental-assessment-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/supplementary-documents/supplementary-upload', function (req, res) {
  req.session.data['supplementary-upload-complete'] = 'true'
  res.redirect('../application-details')
})

// Fallback for any supplementary document page not explicitly handled above
router.post('/supplementary-documents/:page', function (req, res) {
  req.session.data[`${req.params.page}-complete`] = 'true'
  res.redirect('../application-details')
})

// -----------------------------------------------
// PLAN CONTENT DOCUMENTS
// -----------------------------------------------

router.post('/plan-content-documents/vision-upload', function (req, res) {
  req.session.data['vision-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-content-documents/spatial-strategy-upload', function (req, res) {
  req.session.data['spatial-strategy-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-content-documents/other-plan-content-upload', function (req, res) {
  req.session.data['other-plan-content-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-content-documents/examination-library-link', function (req, res) {
  if (!req.session.data['supporting-material-link']) {
    req.session.data['supporting-material-link'] = 'https://www.eastborough.gov.uk/local-plan/interactive-map'
  }
  req.session.data['supporting-material-link-complete'] = 'true'
  res.redirect('../application-details')
})

// Fallback for any plan content document page not explicitly handled above
router.post('/plan-content-documents/:page', function (req, res) {
  req.session.data[`${req.params.page}-complete`] = 'true'
  res.redirect('../application-details')
})

// -----------------------------------------------
// PLAN EVIDENCE DOCUMENTS
// -----------------------------------------------

router.post('/plan-evidence-documents/policies-map-upload', function (req, res) {
  req.session.data['policies-map-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/evidence-documents-list-upload', function (req, res) {
  req.session.data['evidence-documents-list-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/housing-requirement-upload', function (req, res) {
  req.session.data['housing-requirement-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/traveller-accommodation-upload', function (req, res) {
  req.session.data['traveller-accommodation-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/other-development-needs-upload', function (req, res) {
  req.session.data['other-development-needs-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/habitats-environmental-assessment-upload', function (req, res) {
  req.session.data['habitats-environmental-assessment-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/topic-papers-upload', function (req, res) {
  req.session.data['topic-papers-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/site-selection-upload', function (req, res) {
  req.session.data['site-selection-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/green-belt-review-upload', function (req, res) {
  req.session.data['green-belt-review-upload-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/plan-evidence-documents/soundness-evidence-upload', function (req, res) {
  req.session.data['soundness-evidence-upload-complete'] = 'true'
  res.redirect('../application-details')
})

// Fallback for any plan evidence document page not explicitly handled above
router.post('/plan-evidence-documents/:page', function (req, res) {
  req.session.data[`${req.params.page}-complete`] = 'true'
  res.redirect('../application-details')
})

router.post('/workshop-info/workshop-venue', function (req, res) {
  req.session.data['workshop-venue-complete'] = 'true'
  res.redirect('../application-details')
})

router.post('/workshop-info/workshop-dates', function (req, res) {
  req.session.data['workshop-dates-complete'] = 'true'
  res.redirect('../application-details')
})

// Fallback for any consultation page not explicitly handled above
router.post('/workshop-info/:page', function (req, res) {
  req.session.data['workshop-started'] = 'true'
  req.session.data[`${req.params.page}-complete`] = 'true'
  res.redirect('../application-details')
})

module.exports = router