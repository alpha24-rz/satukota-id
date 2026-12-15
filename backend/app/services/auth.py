"""Authentication (PBKDF2-SHA256 + HS256 JWT) and Role-Based Access Control (RBAC)."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import AGENCIES_BY_CODE, DATA_DIR
from ..database import get_db
from ..models import DataConflict, User

PBKDF2_ITERATIONS = 200_000
TOKEN_TTL_SECONDS = 12 * 3600  # 12 hours
JWT_SECRET_FILE = DATA_DIR / ".jwt_secret"

bearer_scheme = HTTPBearer(auto_error=False)


def _get_jwt_secret() -> bytes:
    env_secret = (os.getenv("SIMPUL_JWT_SECRET") or os.getenv("SATUKOTA_JWT_SECRET") or "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    if JWT_SECRET_FILE.exists():
        stored = JWT_SECRET_FILE.read_text(encoding="utf-8").strip()
        if stored:
            return stored.encode("utf-8")
    generated = secrets.token_hex(32)
    JWT_SECRET_FILE.write_text(generated, encoding="utf-8")
    try:
        os.chmod(JWT_SECRET_FILE, 0o600)
    except OSError:
        pass
    return generated.encode("utf-8")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(salt),
        PBKDF2_ITERATIONS,
    )
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt_hex),
            iterations,
        )
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(val: str) -> bytes:
    padding = "=" * (-len(val) % 4)
    return base64.urlsafe_b64decode(val + padding)


def create_access_token(user: User) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user.username,
        "uid": user.id,
        "role": user.role,
        "agency_code": user.agency_code,
        "iat": now,
        "exp": now + TOKEN_TTL_SECONDS,
    }
    signing_input = (
        f"{_b64url_encode(json.dumps(header, separators=(',', ':')).encode('utf-8'))}."
        f"{_b64url_encode(json.dumps(payload, separators=(',', ':')).encode('utf-8'))}"
    )
    sig = hmac.new(_get_jwt_secret(), signing_input.encode("ascii"), hashlib.sha256).digest()
    return f"{signing_input}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            raise ValueError("Format token tidak valid")
        signing_input = f"{parts[0]}.{parts[1]}"
        expected_sig = hmac.new(
            _get_jwt_secret(), signing_input.encode("ascii"), hashlib.sha256
        ).digest()
        actual_sig = _b64url_decode(parts[2])
        if not hmac.compare_digest(expected_sig, actual_sig):
            raise ValueError("Tanda tangan token tidak sah")
        payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            raise ValueError("Sesi login telah berakhir")
        return payload
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=401,
            detail="Sesi tidak valid atau telah berakhir. Silakan login kembali.",
        ) from exc


def get_allowed_verval_views(user: User) -> list[str]:
    if user.role == "WALIDATA":
        return ["ALL", "WILAYAH", "DISDUKCAPIL", "DINSOS", "DINKES", "PU", "DLH"]
    code = (user.agency_code or "").upper()
    if code in ("DISDUKCAPIL", "DINSOS"):
        return ["ALL", code]
    return ["WILAYAH", code] if code else ["WILAYAH"]


def get_user_permissions(user: User) -> dict[str, Any]:
    is_walidata = user.role == "WALIDATA"
    allowed_views = get_allowed_verval_views(user)
    return {
        "allowed_tabs": ["verval", "connector", "map", "system"] if is_walidata else ["verval", "connector", "map"],
        "allowed_verval_views": allowed_views,
        "default_verval_view": allowed_views[0],
        "allowed_upload_agencies": (
            ["DISDUKCAPIL", "DINSOS", "DINKES", "PU", "DLH"]
            if is_walidata
            else ([user.agency_code] if user.agency_code else [])
        ),
        "can_reveal_pii": is_walidata,
        "can_manage_policies": is_walidata,
        "can_use_mcp": is_walidata,
        "can_config_ai": is_walidata,
        "can_reset_demo": is_walidata,
        "can_resolve_conflicts": True,
    }


def serialize_user(user: User) -> dict[str, Any]:
    agency_meta = AGENCIES_BY_CODE.get(user.agency_code or "") if user.agency_code else None
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "title": user.title,
        "role": user.role,
        "role_label": "Walidata & Koordinator" if user.role == "WALIDATA" else "Operator OPD",
        "agency_code": user.agency_code,
        "agency_name": agency_meta["short_name"] if agency_meta else "Diskominfo & Bappeda",
        "permissions": get_user_permissions(user),
        "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
    }


def actor_agency_for(user: User) -> str:
    return (user.agency_code or "DISKOMINFO").upper()


def actor_label_for(user: User) -> str:
    return f"{user.role}:{user.username}"


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=401,
            detail="Autentikasi diperlukan. Silakan login terlebih dahulu.",
        )
    payload = decode_access_token(credentials.credentials)
    username = payload.get("sub")
    if not username:
        raise HTTPException(status_code=401, detail="Token tidak memuat identitas pengguna.")
    user = db.execute(select(User).where(User.username == username)).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Akun pengguna tidak ditemukan atau nonaktif.")
    return user


def require_walidata(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "WALIDATA":
        raise HTTPException(
            status_code=403,
            detail="Akses ditolak: fitur ini khusus untuk peran Walidata (Diskominfo & Bappeda).",
        )
    return current_user


def assert_agency_upload_access(user: User, agency_code: str) -> None:
    if user.role == "WALIDATA":
        return
    if (user.agency_code or "").upper() != agency_code.upper():
        own = AGENCIES_BY_CODE.get(user.agency_code or "", {}).get("short_name", user.agency_code or "-")
        target = AGENCIES_BY_CODE.get(agency_code.upper(), {}).get("short_name", agency_code)
        raise HTTPException(
            status_code=403,
            detail=f"Akses ditolak: akun Operator {own} hanya berwenang mengelola data {own}, bukan {target}.",
        )


def assert_verval_view_access(user: User, view_code: str, reveal_pii: bool) -> None:
    allowed = get_allowed_verval_views(user)
    selected = (view_code or "ALL").upper().strip()
    if selected not in allowed:
        own = AGENCIES_BY_CODE.get(user.agency_code or "", {}).get("short_name", user.agency_code or "-")
        raise HTTPException(
            status_code=403,
            detail=f"Akses ditolak: akun Operator {own} tidak memiliki izin melihat tampilan data {selected}.",
        )
    if reveal_pii and user.role != "WALIDATA":
        raise HTTPException(
            status_code=403,
            detail="Akses ditolak: membuka sensor NIK (UU PDP) hanya diizinkan untuk peran Walidata.",
        )


def assert_conflict_access(user: User, conflict: DataConflict) -> None:
    if user.role == "WALIDATA":
        return
    own_code = (user.agency_code or "").upper()
    if own_code not in ((conflict.agency_a_code or "").upper(), (conflict.agency_b_code or "").upper()):
        raise HTTPException(
            status_code=403,
            detail=f"Akses ditolak: konflik {conflict.conflict_code} bukan berada dalam kewenangan OPD Anda.",
        )

