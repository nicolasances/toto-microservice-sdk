import * as assert from 'assert';
import * as jwt from 'jsonwebtoken';
import { Server } from 'http';
import { AddressInfo } from 'net';
import { Logger } from '../../src/logger/TotoLogger';
import { TotoAPIController } from '../../src/api/TotoAPIController';
import { ConfigMock } from '../../src/validation/Validator';

const SIGNING_KEY = "fake-key";

describe("TotoAPIController.fileUploadPath", () => {

  let server: Server;
  let baseUrl: string;

  before((done) => {

    Logger.init("file-upload-test");

    const controller = new TotoAPIController({ apiName: "test", config: new ConfigMock() } as any);

    controller.fileUploadPath('/upload', { setCorrelationId: () => { }, parseRequest: () => ({}), processRequest: async () => ({}) } as any, { scopes: ["files:write"] });

    server = controller.app.listen(0, () => {
      baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      done();
    });
  });

  after((done) => {
    server.close(() => done());
  });

  const callUpload = async (claims: any): Promise<number> => {

    const token = jwt.sign(claims, SIGNING_KEY, { expiresIn: 3600 });

    const response = await fetch(`${baseUrl}/upload`, { method: "POST", headers: { authorization: `Bearer ${token}`, "x-correlation-id": "cid" } });

    return response.status;
  }

  it("rejects with 403 an API Key that does not hold the scopes declared on the path", async () => {

    const status = await callUpload({ authProvider: "toto", type: "apikey", keyType: "service", sub: "svc", jti: "k1", scopes: ["other:read"] });

    assert.strictEqual(status, 403);
  });

  it("rejects with 401 an invalid token", async () => {

    const response = await fetch(`${baseUrl}/upload`, { method: "POST", headers: { authorization: "Bearer abc.def.ghi", "x-correlation-id": "cid" } });

    assert.strictEqual(response.status, 401);
  });
});
