
import { APIOptions } from "../model/APIConfiguration";
import { Request } from "express";
import * as jwt from 'jsonwebtoken';
import { UserContext } from "../model/UserContext";
import { googleAuthCheck } from "./GoogleAuthCheck";
import { TotoControllerConfig } from "../model/TotoControllerConfig";
import { AUTH_PROVIDERS } from "../model/AuthProviders";
import { TotoPathOptions } from "../model/TotoPathOptions";
import { Logger } from "../logger/TotoLogger";
import { decodeJWT } from "../util/TokenUtil";
import { SecretsManager } from "../util/CrossCloudSecret";

const extractTokenFromAuthHeader = (authorizationHeader: string): string => {
  return String(authorizationHeader).substring('Bearer'.length + 1);
}

/**
 * Finds out what the Auth Provider of the JWT token is. 
 * For tokens created by toto-auth, the auth provider is provided in the JWT token as a specific "authProvider" field.
 * For tokens created by other IDPs, look at the iss field of the JWT Token
 * 
 * @param tokenJson the JWT token as a json object
 * @returns the auth provider based on the JWT token
 */
const getAuthProvider = (tokenJson: any): string => {

  if (tokenJson.authProvider) return tokenJson.authProvider;

  if (tokenJson.iss && (tokenJson.iss.indexOf("accounts.google.com") > -1)) return AUTH_PROVIDERS.google;

  return "custom";

}

/**
 * Base Validator for HTTP Requests 
 */
export class Validator {

  props: APIOptions;
  config: TotoControllerConfig;
  debugMode: boolean

  /**
   * 
   * @param {object} props Propertiess
   * @param {object} logger the toto logger
   */
  constructor(config: TotoControllerConfig, debugMode: boolean = false) {
    this.props = config.getProps();
    this.config = config;
    this.debugMode = debugMode;
  }

  /**
   * Validates the provided request
   * @param req Request the Express request
   * @returns a Promise
   */
  async validate(req: Request, options?: TotoPathOptions): Promise<UserContext | undefined> {

    // Extraction of the headers
    // Authorization & AuthProvider
    let authorizationHeader = req.headers['authorization'] ?? req.headers['Authorization'];

    // Correlation ID 
    let cid: string = String(req.headers['x-correlation-id']) ?? "";

    const logger = Logger.getInstance();

    if (this.debugMode) logger.compute(cid, `[Validator Debug] - Validation starting with Config props: ${JSON.stringify(this.props)}`)

    // App Version
    let appVersion = req.headers['x-app-version'];

    // Checking Correlation ID
    if (this.props.noCorrelationId == null || this.props.noCorrelationId == false) {

      if (cid == null) throw new ValidationError(400, "No Correlation ID was provided")

    }

    // Checking minimum app version
    // The minimum app version must be in the format major.minor.patch
    if (this.props.minAppVersion) {

      if (appVersion && appVersion < this.props.minAppVersion) throw new ValidationError(412, "The App Version is not compatible with this API", 'app-version-not-compatible')
    }

    // Checking authorization
    // If the config doesn't say to bypass authorization, look for the Auth header
    if (this.props.noAuth == null || this.props.noAuth == false) {

      // Check if Path Options allow for this route to be auth free
      if (!options || options.noAuth !== true) {

        if (!authorizationHeader) throw new ValidationError(401, "No Authorization Header provided")

        return await this.authenticate(String(authorizationHeader), cid, logger);

      }

    }

    return undefined

  }

  /**
   * Authenticates the request based on the Authorization header.
   *
   * Rules:
   * - Only the "toto" and "google" auth providers are supported. Any other provider is rejected.
   * - Any failure while decoding or verifying the token (malformed, bad signature, expired, ...) is rejected.
   * - All rejections are ValidationErrors with code 401.
   *
   * @param {string} authorizationHeader - the value of the Authorization header
   * @param {string} cid - the correlation id
   * @param {Logger} logger - the toto logger
   *
   * @returns {Promise<UserContext>} the user context extracted from the verified token
   */
  private async authenticate(authorizationHeader: string, cid: string, logger: Logger): Promise<UserContext> {

    try {

      // Decode the JWT token
      const decodedToken = decodeJWT(authorizationHeader);

      // Retrieve the auth provider from the JWT Token
      const authProvider = getAuthProvider(decodedToken).toLowerCase();

      if (this.debugMode === true) logger.compute(cid, `[Validator Debug] - Auth Provider: [${authProvider}]`)

      if (authProvider === AUTH_PROVIDERS.toto) {

        if (this.debugMode === true) logger.compute(cid, `[Validator Debug] - Using Toto Auth Provider. Verifying token`);

        // Verify the token using the Toto JWT signing key
        const jwtPayload = jwt.verify(extractTokenFromAuthHeader(authorizationHeader), this.config.getSigningKey()) as any;

        return { email: jwtPayload.user, authProvider: jwtPayload.authProvider, userId: jwtPayload.user };
      }

      if (authProvider === AUTH_PROVIDERS.google) {

        if (this.debugMode === true) logger.compute(cid, `[Validator Debug] - Using Google Auth Provider`)

        // The audience that the token is expected to carry
        const expectedAudience = this.config.getExpectedAudience();

        if (this.debugMode === true) logger.compute(cid, `[Validator Debug] - Expected Audience: [${expectedAudience}]`)

        const googleUserContext = await googleAuthCheck(cid, authorizationHeader, String(expectedAudience), logger, this.debugMode);

        if (this.debugMode === true) logger.compute(cid, `[Validator Debug] - UserContext created by Google Auth Check: [${JSON.stringify(googleUserContext)}]`)

        return googleUserContext;
      }

    } catch (error) {

      if (error instanceof ValidationError) throw error;

      if (this.debugMode === true) logger.compute(cid, `[Validator Debug] - Token validation failed: ${error}`)

      throw new ValidationError(401, "Invalid authorization token");
    }

    throw new ValidationError(401, "Unsupported auth provider");
  }
}

export class ValidationError extends Error {

  code: number;
  message: string;
  subcode: string | undefined;

  constructor(code: number, message: string, subcode?: string) {
    super()

    this.code = code;
    this.message = message;
    this.subcode = subcode;
  }
}

export class LazyValidator extends Validator {

  constructor() {
    super(new ConfigMock());
  }

}

export class ConfigMock extends TotoControllerConfig {

  getMongoSecretNames(): { userSecretName: string; pwdSecretName: string; } | null {
    throw new Error("Method not implemented.");
  }

  constructor() {
    super(new SecretsManager({ hyperscaler: "aws", hyperscalerConfiguration: { awsRegion: "eu-north-1", environment: "dev" } }));
  }

  getSigningKey(): string {
    return "fake-key";
  }

  async load(): Promise<any> {
    return {}
  }
  getProps(): APIOptions {
    return {}
  }
  getExpectedAudience(): string {
    return ""
  }

}