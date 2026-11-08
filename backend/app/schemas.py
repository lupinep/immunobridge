"""Request bodies."""

from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

Language = Literal["en", "ha", "pcm"]
Role = Literal["worker", "reviewer", "supervisor"]
Mode = Literal["worker_to_household", "household_to_worker"]
Direction = Literal["en_to_ha", "ha_to_en"]


class _NewAccount(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=80)
    username: str = Field(..., min_length=3, max_length=32)
    password: str = Field(..., min_length=8, max_length=128)
    facility: Optional[str] = Field(None, max_length=120)

    @field_validator("username")
    @classmethod
    def _username(cls, value: str) -> str:
        value = value.strip().lower()
        if not all(c.isalnum() or c in "._-" for c in value):
            raise ValueError("Use letters, numbers, dots, dashes or underscores only.")
        return value

    @field_validator("full_name", "facility")
    @classmethod
    def _strip(cls, value: Optional[str]) -> Optional[str]:
        return value.strip() if value else value


class RegisterRequest(_NewAccount):
    """Only used once, to create the first (supervisor) account."""


class UserCreate(_NewAccount):
    """A supervisor adding a team member directly (e.g. a reviewer who is not a developer)."""
    role: Role = "worker"


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=32)
    password: str = Field(..., min_length=1, max_length=128)


class PasswordChange(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=8, max_length=128)


class PasswordReset(BaseModel):
    password: str = Field(..., min_length=8, max_length=128)


class UserUpdate(BaseModel):
    role: Optional[Role] = None
    is_active: Optional[bool] = None


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)
    source_lang: Language
    target_lang: Language
    mode: Mode = "worker_to_household"


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1000)
    language: Language = "en"
    voice: Literal["female", "male"] = "female"


class PhraseCreate(BaseModel):
    english: str = Field(..., min_length=1, max_length=500)
    hausa: str = Field(..., min_length=1, max_length=500)
    pidgin: Optional[str] = Field(None, max_length=500)
    topic: str = Field("general", max_length=40)
    direction: Direction = "en_to_ha"


class PhraseUpdate(BaseModel):
    english: Optional[str] = Field(None, min_length=1, max_length=500)
    hausa: Optional[str] = Field(None, min_length=1, max_length=500)
    pidgin: Optional[str] = Field(None, max_length=500)
    topic: Optional[str] = Field(None, max_length=40)
    is_verified: Optional[bool] = None
