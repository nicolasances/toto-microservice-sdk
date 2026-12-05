from typing import List, Optional


class UserContext: 
    
    email: str
    user_id: Optional[str]
    auth_provider: Optional[str]
    token_type: Optional[str]      # "apikey" for API Keys, None otherwise
    scopes: Optional[List[str]]    # The scopes held by the API Key. Only set for API Keys
    api_key_id: Optional[str]      # The jti of the API Key. Only set for API Keys
    api_key_type: Optional[str]    # "user" or "service" (the keyType claim). Only set for API Keys
    
    def __init__(self, email: str, user_id: str = None, auth_provider: str = None, token_type: str = None, scopes: List[str] = None, api_key_id: str = None, api_key_type: str = None) -> None:
        self.email = email
        self.user_id = user_id if user_id is not None else email
        self.auth_provider = auth_provider
        self.token_type = token_type
        self.scopes = scopes
        self.api_key_id = api_key_id
        self.api_key_type = api_key_type
