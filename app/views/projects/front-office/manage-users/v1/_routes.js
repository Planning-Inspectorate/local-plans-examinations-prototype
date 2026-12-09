const govukPrototypeKit = require('govuk-prototype-kit')
const router = govukPrototypeKit.requests.setupRouter()

router.get('/{*splat}', function(req, res, next){
  // Add return to task list
  res.locals['return'] = true

  next()
})

router.post('/add-name', function (req, res) {
  res.redirect('add-email')
})

router.post('/add-email', function (req, res) {
  res.redirect('user-type')
})

router.post('/user-type', function (req, res) {
  if (req.body.userType === 'admin') {
    res.redirect('check-admin')
  } else {
    res.redirect('user-plans')
  }
})

router.post('/user-plans', function (req, res) {
  res.redirect('plan-access')
})

router.post('/plan-access', function (req, res) {
  res.redirect('check')
})

router.post('/check', function (req, res) {
  req.session.data['added'] = true
  res.redirect('manage-users')
})

router.post('/remove-user', function (req, res) {
  req.session.data['removed'] = true
  res.redirect('manage-users')
})

router.post('/edit-user', function (req, res) {
  req.session.data['edited'] = true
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
