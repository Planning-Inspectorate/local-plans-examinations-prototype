const govukPrototypeKit = require('govuk-prototype-kit')
const router = govukPrototypeKit.requests.setupRouter()

router.get('/{*splat}', function(req, res, next){
  // Add return to task list
  res.locals['return'] = true

  next()
})

// Add user journey
router.post('/user-details', function (req, res) {
  if (req.session.data['checking'] === 'true') {
    return res.redirect('check')
  }
  res.redirect('user-type')
})

router.post('/user-type', function (req, res) {
  res.redirect('check')
})

router.post('/check', function (req, res) {
  req.session.data['checking'] = ''
  req.session.data['added'] = true
  res.redirect('manage-users')
})

router.post('/edit-details', function (req, res) {
  req.session.data['edited'] = true
  res.redirect('manage-users')
})

router.post('/edit-type', function (req, res) {
  req.session.data['edited'] = true
  res.redirect('manage-users')
})

router.post('/remove-user', function (req, res) {
  req.session.data['removed'] = true
  res.redirect('manage-users')
})

// Show each banner once, then clear it
router.get(/manage-users$/, function (req, res, next) {
  ['added', 'removed', 'edited'].forEach(function (flag) {
    res.locals[flag] = req.session.data[flag]
    delete req.session.data[flag]
  })
  next()
})

module.exports = router
