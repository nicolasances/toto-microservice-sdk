import * as assert from 'assert';
import * as jwt from 'jsonwebtoken';
import { Request } from 'express';
import { Logger } from '../../src/logger/TotoLogger';
import { ConfigMock, ValidationError, Validator } from '../../src/validation/Validator';

const SIGNING_KEY = "fake-key";

/**
 * Builds a minimal Express-like request carrying the given headers.
 *
 * @param {Record<string, string>} headers - the HTTP headers of the request
 *
 * @returns {Request} a request usable by the Validator
 */
const buildRequest = (headers: Record<string, string>): Request => ({ headers: { "x-correlation-id": "test-cid", ...headers } } as unknown as Request);

/**
 * Asserts that the given promise is rejected with a ValidationError with the given code.
 *
 * @param {Promise<any>} promise - the promise expected to be rejected
 * @param {number} expectedCode - the expected HTTP code of the ValidationError
 */
const assertRejectsWithValidationError = async (promise: Promise<any>, expectedCode: number): Promise<void> => {

  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ValidationError, `Expected a ValidationError but got: ${error}`);
    assert.strictEqual((error as ValidationError).code, expectedCode);

    return;
  }

  assert.fail("Expected the validation to fail, but it passed");
}

describe("Validator.validate", () => {

  const validator = new Validator(new ConfigMock());

  before(() => {
    Logger.init("validator-test");
  });

  it("rejects with 401 a token with an unsupported auth provider", async () => {

    const token = jwt.sign({ authProvider: "custom", user: "someone" }, "some-other-key");

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: `Bearer ${token}` })), 401);
  });

  it("rejects with 401 an unsigned token with an unsupported auth provider", async () => {

    const token = jwt.sign({ authProvider: "custom" }, "", { algorithm: "none" });

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: `Bearer ${token}` })), 401);
  });

  it("rejects with 401 a token that has no auth provider and no Google issuer", async () => {

    const token = jwt.sign({ user: "someone" }, SIGNING_KEY);

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: `Bearer ${token}` })), 401);
  });

  it("rejects with 401 a bearer value that is not a JWT", async () => {

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: "Bearer abc" })), 401);
  });

  it("rejects with 401 a bearer value whose payload is not valid JSON", async () => {

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: "Bearer abc.def.ghi" })), 401);
  });

  it("rejects with 401 a Toto token signed with the wrong key", async () => {

    const token = jwt.sign({ authProvider: "toto", user: "someone" }, "wrong-key");

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: `Bearer ${token}` })), 401);
  });

  it("rejects with 401 an expired Toto token", async () => {

    const token = jwt.sign({ authProvider: "toto", user: "someone" }, SIGNING_KEY, { expiresIn: -60 });

    await assertRejectsWithValidationError(validator.validate(buildRequest({ authorization: `Bearer ${token}` })), 401);
  });

  it("rejects with 401 a request without Authorization header", async () => {

    await assertRejectsWithValidationError(validator.validate(buildRequest({})), 401);
  });

  it("accepts a valid Toto token and returns the user context", async () => {

    const token = jwt.sign({ authProvider: "toto", user: "someone@example.com" }, SIGNING_KEY, { expiresIn: 60 });

    const userContext = await validator.validate(buildRequest({ authorization: `Bearer ${token}` }));

    assert.deepStrictEqual(userContext, { email: "someone@example.com", authProvider: "toto", userId: "someone@example.com" });
  });

  it("lets a path configured with noAuth through without Authorization header", async () => {

    const userContext = await validator.validate(buildRequest({}), { noAuth: true } as any);

    assert.strictEqual(userContext, undefined);
  });

});
