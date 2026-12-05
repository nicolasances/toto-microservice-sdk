import base64
import json
import jwt
from typing import List, Optional

from totoms.model.PathOptions import PathOptions
from totoms.model.TotoConfig import TotoControllerConfig

class TokenVerificationResult:
    code: int
    message: str
    user_email: str
    auth_provider: str
    subcode: Optional[str]
    user_id: Optional[str]
    token_type: Optional[str]      # "apikey" for API Keys, None otherwise
    scopes: Optional[List[str]]
    api_key_id: Optional[str]
    api_key_type: Optional[str]    # "user" or "service"
    
    def __init__(self, code: str, message: str, user_email: str = None, auth_provider: str = None, subcode: str = None, user_id: str = None, token_type: str = None, scopes: List[str] = None, api_key_id: str = None, api_key_type: str = None) -> None:
        self.code = code
        self.message = message
        self.user_email = user_email
        self.auth_provider = auth_provider
        self.subcode = subcode
        self.user_id = user_id if user_id is not None else user_email
        self.token_type = token_type
        self.scopes = scopes
        self.api_key_id = api_key_id
        self.api_key_type = api_key_type
    
class TotoTokenVerifier: 
    
    def __init__(self, config: TotoControllerConfig, cid: str = None): 
        
        self.cid = cid
        
        # Load the JWT signing key
        self.jwt_key = config.jwt_key
        self.jwt_toto_audience = config.jwt_expected_audience

    def decode_jwt(self, token: str) -> str:
        token_payload = token.split('.')[1]
        
        # Add padding if necessary
        rem = len(token_payload) % 4
        if rem > 0:
            token_payload += '=' * (4 - rem)
        
        decoded_token = json.loads(base64.urlsafe_b64decode(token_payload).decode('utf-8'))
        
        return decoded_token

    def get_auth_provider(self, decoded_token: str) -> str:
        if 'authProvider' in decoded_token:
            return decoded_token['authProvider']
        
        if 'iss' in decoded_token and decoded_token['iss'].startswith('https://accounts.google.com'):
            return 'google'

        return 'custom'
        
    
    def build_api_key_result(self, decoded_token: dict, path_options: Optional[PathOptions]) -> TokenVerificationResult: 
        """ Builds the verification result for an API Key whose signature and expiration were already verified
        
        Rules: 
        - keyType ("user" or "service"), sub, jti, exp and scopes (list of strings) are required, otherwise 401
        - for user keys email = sub, for service keys email is empty
        - deny by default: unless the path is no_auth, the key needs at least one of the scopes declared on the path, otherwise 403 insufficient-scope
        """
        scopes = decoded_token.get("scopes")
        key_type = decoded_token.get("keyType")
        
        valid_scopes = isinstance(scopes, list) and all(isinstance(scope, str) for scope in scopes)
        
        if key_type not in ("user", "service") or not valid_scopes or not decoded_token.get("sub") or not decoded_token.get("jti") or decoded_token.get("exp") is None: 
            return TokenVerificationResult(code = 401, message = "JWT verification failed. Invalid API Key.")
        
        is_open_path = path_options is not None and path_options.no_auth
        path_scopes = (path_options.scopes if path_options is not None else None) or []
        
        if not is_open_path and not any(scope in scopes for scope in path_scopes): 
            return TokenVerificationResult(code = 403, message = "The API Key does not have a scope that allows this operation.", subcode = "insufficient-scope")
        
        sub = decoded_token["sub"]
        
        return TokenVerificationResult(code = 200, message = "Token is valid.", user_email = sub if key_type == "user" else "", user_id = sub, auth_provider = decoded_token.get("authProvider"), token_type = "apikey", scopes = scopes, api_key_id = decoded_token["jti"], api_key_type = key_type)
    
    def verify_token(self, jwt_token: str, path_options: Optional[PathOptions] = None) -> TokenVerificationResult:
        
        # Verify that the Authorization token is valid
        decoded_token = None
        
        decoded_token = self.decode_jwt(jwt_token)
        
        auth_provider = self.get_auth_provider(decoded_token)
        
        # Check if the auth provider is toto
        if auth_provider == 'toto':
            
            # Verify the signature 
            try: 
                
                decoded_token = jwt.decode(jwt_token, self.jwt_key, algorithms=['HS256'])
                
                if decoded_token.get("type") == "apikey": 
                    return self.build_api_key_result(decoded_token, path_options)
                
                return TokenVerificationResult(code = 200, message = "Token is valid.", user_email = decoded_token.get("user"), auth_provider = decoded_token.get("authProvider"))
                
            except jwt.exceptions.InvalidSignatureError: 
                return TokenVerificationResult(code = 401, message = "JWT verification failed. Invalid Signature.")
            except jwt.ExpiredSignatureError: 
                return TokenVerificationResult(code = 401, message = "JWT verification failed. Token expired.")
            except jwt.InvalidTokenError: 
                print(f"JWT verification failed. Invalid token: {jwt_token}")
                return TokenVerificationResult(code = 401, message = "JWT verification failed. Invalid token.")
        
        else: 
            # Assuming the auth provider to be 'google' 
            # Verify the audience 
            if decoded_token.get("aud") != self.jwt_toto_audience:
                return TokenVerificationResult(code = 401, message = "JWT verification failed. Invalid Audience.")
            
        return TokenVerificationResult(code = 200, message = "Token is valid.", user_email = decoded_token.get("sub"), auth_provider = auth_provider)
