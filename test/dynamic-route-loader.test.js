const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function dynamicHandlers(resolve, load) {
  const handlers = [];
  const router = { use(...args) { handlers.push(args); } };
  function mockRequire(name) {
    if (name === 'govuk-prototype-kit') return { requests: { setupRouter: () => router } };
    if (name === 'multer') return () => ({});
    if (name === 'resolved-route') return load();
    return {};
  }
  mockRequire.resolve = resolve;
  const filename = path.resolve(__dirname, '../app/routes.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require: mockRequire,
    module: { exports: {} },
    console: { log() { assert.fail('Unexpected loader log'); } }
  }, { filename });
  return handlers.slice(-2).map(([, handler]) => handler);
}

for (const [index, journey, expected] of [
  [0, 'manage', 'projects/back-office/GW3/manage/v5/'],
  [1, undefined, 'projects/back-office/create-case/v6/']
]) {
  const params = journey
    ? { projects: 'projects', service: 'back-office', prototype: 'GW3', journey, version: '5' }
    : { projects: 'projects', service: 'back-office', prototype: 'create-case', version: '6' };

  test(`dynamic loader ${index} skips an absent optional router`, () => {
    const handler = dynamicHandlers(modulePath => {
      assert.equal(modulePath, `./views/${expected}_routes`);
      throw Object.assign(new Error('missing router'), { code: 'MODULE_NOT_FOUND' });
    })[index];
    const res = { locals: {} };
    let called = false;
    handler({ params }, res, error => { assert.equal(error, undefined); called = true; });
    assert.equal(called, true);
    assert.equal(res.locals.location, expected);
  });

  test(`dynamic loader ${index} runs routers and does not hide their errors`, () => {
    const handlerError = new Error('router failed');
    let handled = false;
    const handler = dynamicHandlers(() => 'resolved-route', () => () => {
      handled = true;
      throw handlerError;
    })[index];
    assert.throws(() => handler({ params }, { locals: {} }, () => {}), error => error === handlerError);
    assert.equal(handled, true);

    const dependencyError = Object.assign(new Error('missing dependency'), { code: 'MODULE_NOT_FOUND' });
    const broken = dynamicHandlers(() => 'resolved-route', () => { throw dependencyError; })[index];
    assert.throws(() => broken({ params }, { locals: {} }, () => {}), error => error === dependencyError);
  });

  test(`dynamic loader ${index} forwards other resolution errors`, () => {
    const resolutionError = new Error('resolution failed');
    const handler = dynamicHandlers(() => { throw resolutionError; })[index];
    let forwarded;
    handler({ params }, { locals: {} }, error => { forwarded = error; });
    assert.equal(forwarded, resolutionError);
  });
}
