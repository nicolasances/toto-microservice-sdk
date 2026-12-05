import time
import types

import jwt
import pytest

from totoms.TotoDelegateDecorator import validate_request
from totoms.TotoTokenVerifier import TotoTokenVerifier
from totoms.model.PathOptions import PathOptions

SIGNING_KEY = "fake-key"


def make_config():
    return types.SimpleNamespace(jwt_key=SIGNING_KEY, jwt_expected_audience="aud", is_path_excluded=lambda path: False)


def user_key_claims():
    return {"authProvider": "toto", "type": "apikey", "keyType": "user", "sub": "me@example.com", "name": "my key", "jti": "key-1", "scopes": ["expenses:read", "expenses:write"], "exp": int(time.time()) + 3600}


def service_key_claims():
    return {"authProvider": "toto", "type": "apikey", "keyType": "service", "sub": "billing-service", "issuedBy": "me@example.com", "jti": "key-2", "scopes": ["expenses:read"], "exp": int(time.time()) + 3600}


def sign(claims, key=SIGNING_KEY):
    return jwt.encode(claims, key, algorithm="HS256")


def verify(claims, options=None):
    return TotoTokenVerifier(make_config()).verify_token(sign(claims), options)


def test_accepts_valid_key_with_matching_scope():
    result = verify(user_key_claims(), PathOptions(scopes=["other:read", "expenses:read"]))

    assert result.code == 200
    assert result.token_type == "apikey"
    assert result.scopes == ["expenses:read", "expenses:write"]
    assert result.api_key_id == "key-1"
    assert result.api_key_type == "user"


def test_rejects_with_403_valid_key_without_matching_scope():
    result = verify(user_key_claims(), PathOptions(scopes=["admin:all"]))

    assert result.code == 403
    assert result.subcode == "insufficient-scope"


def test_rejects_with_403_valid_key_on_path_without_scopes():
    assert verify(user_key_claims(), PathOptions()).code == 403


def test_rejects_with_403_valid_key_when_no_options():
    assert verify(user_key_claims()).code == 403


def test_rejects_with_403_valid_key_on_path_with_empty_scopes():
    assert verify(user_key_claims(), PathOptions(scopes=[])).code == 403


def test_rejects_with_401_expired_key():
    claims = user_key_claims()
    claims["exp"] = int(time.time()) - 10

    assert verify(claims, PathOptions(scopes=["expenses:read"])).code == 401


@pytest.mark.parametrize("claim", ["exp", "jti", "scopes", "sub", "keyType"])
def test_rejects_with_401_key_missing_required_claim(claim):
    claims = user_key_claims()
    del claims[claim]

    assert verify(claims, PathOptions(scopes=["expenses:read"])).code == 401


def test_rejects_with_401_key_with_unknown_key_type():
    claims = user_key_claims()
    claims["keyType"] = "robot"

    assert verify(claims, PathOptions(scopes=["expenses:read"])).code == 401


def test_rejects_with_401_key_with_scopes_not_a_list_of_strings():
    claims = user_key_claims()
    claims["scopes"] = "expenses:read"

    assert verify(claims, PathOptions(scopes=["expenses:read"])).code == 401


def test_rejects_with_401_key_signed_with_wrong_key():
    token = sign(user_key_claims(), key="wrong-key")

    assert TotoTokenVerifier(make_config()).verify_token(token, PathOptions(scopes=["expenses:read"])).code == 401


def test_user_key_exposes_email_equal_to_sub():
    result = verify(user_key_claims(), PathOptions(scopes=["expenses:read"]))

    assert result.user_email == "me@example.com"
    assert result.user_id == "me@example.com"


def test_service_key_exposes_empty_email():
    result = verify(service_key_claims(), PathOptions(scopes=["expenses:read"]))

    assert result.user_email == ""
    assert result.user_id == "billing-service"
    assert result.api_key_type == "service"


def test_toto_user_token_on_scoped_path_is_unchanged():
    result = verify({"authProvider": "toto", "user": "someone@example.com", "exp": int(time.time()) + 3600}, PathOptions(scopes=["expenses:read"]))

    assert result.code == 200
    assert result.user_email == "someone@example.com"
    assert result.token_type is None


def test_toto_service_token_on_path_without_scopes_is_unchanged():
    result = verify({"authProvider": "toto", "user": "toto-service", "exp": int(time.time()) + 3600})

    assert result.code == 200


def test_no_auth_path_does_not_apply_scopes_to_a_key():
    result = verify(user_key_claims(), PathOptions(no_auth=True))

    assert result.code == 200


@pytest.mark.asyncio
async def test_validate_request_returns_403_with_subcode_for_key_without_scope():
    request = types.SimpleNamespace(headers={"x-correlation-id": "cid", "Authorization": f"Bearer {sign(user_key_claims())}"}, url=types.SimpleNamespace(path="/x"))

    result = await validate_request(request, make_config(), PathOptions(scopes=["admin:all"]))

    assert result.validation_passed is False
    assert result.error_code == 403
    assert result.error_subcode == "insufficient-scope"
