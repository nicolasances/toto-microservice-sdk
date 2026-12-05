export interface UserContext {

    userId: string,
    email: string,
    authProvider: string,

    /**
     * How the caller authenticated. Only set (to "apikey") for API Keys.
     */
    tokenType?: "user" | "apikey",

    /**
     * The scopes held by the caller. Only set for API Keys.
     */
    scopes?: string[],

    /**
     * The id (jti) of the API Key. Only set for API Keys.
     */
    apiKeyId?: string,

    /**
     * The kind of API Key (keyType claim). Only set for API Keys.
     */
    apiKeyType?: "user" | "service"

}
