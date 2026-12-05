import * as assert from 'assert';
import * as jwt from 'jsonwebtoken';
import { Request } from 'express';
import { Logger } from '../../src/logger/TotoLogger';
import { ConfigMock, ValidationError, Validator } from '../../src/validation/Validator';

const SIGNING_KEY = "fake-key";

const buildRequest = (token: string): Request => ({ headers: { "x-correlation-id": "test-cid", authorization: `Bearer ${token}` } } as unknown as Request);

const userKeyClaims = (): any => ({ authProvider: "toto", type: "apikey", keyType: "user", sub: "me@example.com", name: "my key", jti: "key-1", scopes: ["expenses:read", "expenses:write"] });

const serviceKeyClaims = (): any => ({ authProvider: "toto", type: "apikey", keyType: "service", sub: "billing-service", issuedBy: "me@example.com", jti: "key-2", scopes: ["expenses:read"] });

const signKey = (claims: any, expiresIn: number | null = 3600): string => jwt.sign(claims, SIGNING_KEY, expiresIn === null ? {} : { expiresIn });

/**
 * Asserts that the promise is rejected with a ValidationError with the given code (and subcode, if given)
 */
const assertRejects = async (promise: Promise<any>, expectedCode: number, expectedSubcode?: string): Promise<void> => {

  try {
    await promise;
  } catch (error) {
    assert.ok(error instanceof ValidationError, `Expected a ValidationError but got: ${error}`);
    assert.strictEqual((error as ValidationError).code, expectedCode);
    if (expectedSubcode) assert.strictEqual((error as ValidationError).subcode, expectedSubcode);

    return;
  }

  assert.fail("Expected the validation to fail, but it passed");
}

describe("Validator.validate with API Keys", () => {

  const validator = new Validator(new ConfigMock());

  before(() => {
    Logger.init("apikey-validator-test");
  });

  it("accepts a valid key holding one of the scopes declared on the path", async () => {

    const userContext = await validator.validate(buildRequest(signKey(userKeyClaims())), { scopes: ["other:read", "expenses:read"] });

    assert.ok(userContext);
    assert.strictEqual(userContext!.tokenType, "apikey");
    assert.deepStrictEqual(userContext!.scopes, ["expenses:read", "expenses:write"]);
    assert.strictEqual(userContext!.apiKeyId, "key-1");
    assert.strictEqual(userContext!.apiKeyType, "user");
  });

  it("rejects with 403 insufficient-scope a valid key without a matching scope", async () => {

    await assertRejects(validator.validate(buildRequest(signKey(userKeyClaims())), { scopes: ["admin:all"] }), 403, "insufficient-scope");
  });

  it("rejects with 403 insufficient-scope a valid key on a path without scopes", async () => {

    await assertRejects(validator.validate(buildRequest(signKey(userKeyClaims())), {}), 403, "insufficient-scope");
  });

  it("rejects with 403 insufficient-scope a valid key on a path with no options", async () => {

    await assertRejects(validator.validate(buildRequest(signKey(userKeyClaims()))), 403, "insufficient-scope");
  });

  it("rejects with 403 a valid key on a path with an empty scopes list", async () => {

    await assertRejects(validator.validate(buildRequest(signKey(userKeyClaims())), { scopes: [] }), 403, "insufficient-scope");
  });

  it("rejects with 401 an expired key", async () => {

    await assertRejects(validator.validate(buildRequest(signKey(userKeyClaims(), -10)), { scopes: ["expenses:read"] }), 401);
  });

  it("rejects with 401 a key without exp", async () => {

    await assertRejects(validator.validate(buildRequest(signKey(userKeyClaims(), null)), { scopes: ["expenses:read"] }), 401);
  });

  for (const claim of ["jti", "scopes", "sub", "keyType"]) {

    it(`rejects with 401 a key missing ${claim}`, async () => {

      const claims = userKeyClaims();
      delete claims[claim];

      await assertRejects(validator.validate(buildRequest(signKey(claims)), { scopes: ["expenses:read"] }), 401);
    });
  }

  it("rejects with 401 a key with an unknown keyType", async () => {

    const claims = userKeyClaims();
    claims.keyType = "robot";

    await assertRejects(validator.validate(buildRequest(signKey(claims)), { scopes: ["expenses:read"] }), 401);
  });

  it("rejects with 401 a key whose scopes is not an array of strings", async () => {

    const claims = userKeyClaims();
    claims.scopes = "expenses:read";

    await assertRejects(validator.validate(buildRequest(signKey(claims)), { scopes: ["expenses:read"] }), 401);
  });

  it("rejects with 401 a key signed with the wrong key", async () => {

    const token = jwt.sign(userKeyClaims(), "wrong-key", { expiresIn: 3600 });

    await assertRejects(validator.validate(buildRequest(token), { scopes: ["expenses:read"] }), 401);
  });

  it("exposes email equal to sub for a user key", async () => {

    const userContext = await validator.validate(buildRequest(signKey(userKeyClaims())), { scopes: ["expenses:read"] });

    assert.strictEqual(userContext!.email, "me@example.com");
    assert.strictEqual(userContext!.userId, "me@example.com");
  });

  it("exposes an empty email for a service key", async () => {

    const userContext = await validator.validate(buildRequest(signKey(serviceKeyClaims())), { scopes: ["expenses:read"] });

    assert.strictEqual(userContext!.email, "");
    assert.strictEqual(userContext!.userId, "billing-service");
    assert.strictEqual(userContext!.apiKeyType, "service");
  });

  it("keeps accepting a toto user token on a scoped path", async () => {

    const token = jwt.sign({ authProvider: "toto", user: "someone@example.com" }, SIGNING_KEY, { expiresIn: 3600 });

    const userContext = await validator.validate(buildRequest(token), { scopes: ["expenses:read"] });

    assert.strictEqual(userContext!.email, "someone@example.com");
    assert.strictEqual(userContext!.tokenType, undefined);
  });

  it("keeps accepting a toto user token on a path without scopes", async () => {

    const token = jwt.sign({ authProvider: "toto", user: "someone@example.com" }, SIGNING_KEY, { expiresIn: 3600 });

    const userContext = await validator.validate(buildRequest(token), {});

    assert.strictEqual(userContext!.email, "someone@example.com");
  });

  it("keeps accepting the toto-service token on a path without scopes", async () => {

    const token = jwt.sign({ authProvider: "toto", user: "toto-service" }, SIGNING_KEY, { expiresIn: 3600 });

    const userContext = await validator.validate(buildRequest(token));

    assert.strictEqual(userContext!.userId, "toto-service");
  });

  it("lets a noAuth path through when called with an API Key", async () => {

    const userContext = await validator.validate(buildRequest(signKey(userKeyClaims())), { noAuth: true });

    assert.strictEqual(userContext, undefined);
  });

});
