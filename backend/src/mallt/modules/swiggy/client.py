"""Talks to Swiggy's MCP servers (https://mcp.swiggy.com/builders/): OAuth 2.1 with PKCE and
Dynamic Client Registration, then JSON-RPC ``tools/call`` over Streamable HTTP.

Swiggy runs the transport in stateless JSON mode (no session id, plain JSON replies), so this is
plain ``httpx``; there is no MCP SDK dependency. Tokens are passed in and never logged.
"""

import base64
import hashlib
import json
import secrets
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlencode

import httpx

PROTOCOL_VERSION = "2025-06-18"
SCOPE = "mcp:tools"


class SwiggyError(Exception):
    """Swiggy refused or failed a call. ``message`` is Swiggy's own wording when it gave one."""

    def __init__(self, message: str, *, retry_after: int | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.retry_after = retry_after


class SwiggyAuthError(SwiggyError):
    """The access token is missing, expired or revoked: refresh it or sign in again."""


class SwiggyUnavailable(SwiggyError):
    """Network failure, timeout or 5xx: nothing is known about whether the call took effect."""


@dataclass(frozen=True)
class Tokens:
    access_token: str
    refresh_token: str | None
    expires_in: int


def new_verifier() -> str:
    return secrets.token_urlsafe(32)


def challenge_for(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode()).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode()


def read_tool_data(result: dict[str, Any]) -> dict[str, Any]:
    """The machine-readable payload of a CallToolResult (Swiggy's "Read tool results" guide)."""
    structured = result.get("structuredContent")
    text = next(
        (b.get("text") for b in result.get("content") or [] if b.get("type") == "text"), None
    )
    envelope: Any = None
    if text:
        try:
            envelope = json.loads(text)
        except json.JSONDecodeError:
            envelope = None  # a prose summary for chat clients

    def failed(p: Any) -> bool:
        return isinstance(p, dict) and p.get("success") is False and p.get("error") is not None

    if result.get("isError") or failed(structured) or failed(envelope):
        source = (
            structured if isinstance(structured, dict) and structured.get("error") else envelope
        )
        error = source.get("error") if isinstance(source, dict) else None
        message = error.get("message") if isinstance(error, dict) else error
        raise SwiggyError(str(message or text or "Swiggy could not do that."))
    if isinstance(structured, dict) and structured:
        return structured
    if isinstance(envelope, dict):
        siblings = {k: v for k, v in envelope.items() if k not in ("success", "message", "data")}
        data = envelope.get("data")
        if isinstance(data, dict):
            return {**siblings, **data}
        return siblings
    raise SwiggyError("Swiggy sent an answer we could not read.")


class SwiggyClient:
    def __init__(
        self,
        base_url: str,
        *,
        client_name: str = "MallT",
        timeout_s: float = 20,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.client_name = client_name
        self.timeout_s = timeout_s
        self.transport = transport

    def _http(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self.timeout_s, transport=self.transport)

    async def _post(
        self, path: str, body: dict[str, Any], headers: dict[str, str] | None = None
    ) -> httpx.Response:
        try:
            async with self._http() as http:
                return await http.post(f"{self.base_url}{path}", json=body, headers=headers)
        except httpx.HTTPError as exc:
            raise SwiggyUnavailable(type(exc).__name__) from exc

    # --- OAuth -------------------------------------------------------------------------------

    async def register(self, redirect_uri: str) -> str:
        """Dynamic Client Registration (RFC 7591). Returns the client id to authorize with."""
        r = await self._post(
            "/auth/register",
            {
                "client_name": self.client_name,
                "redirect_uris": [redirect_uri],
                "grant_types": ["authorization_code", "refresh_token"],
                "response_types": ["code"],
                "token_endpoint_auth_method": "none",
            },
        )
        if r.status_code >= 500:
            raise SwiggyUnavailable(f"http {r.status_code}")
        if r.status_code >= 400:
            raise SwiggyError("Swiggy did not accept this site's sign-in address.")
        client_id = r.json().get("client_id")
        if not isinstance(client_id, str) or not client_id:
            raise SwiggyError("Swiggy sent an answer we could not read.")
        return client_id

    def authorize_url(self, client_id: str, redirect_uri: str, state: str, verifier: str) -> str:
        query = urlencode(
            {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "code_challenge": challenge_for(verifier),
                "code_challenge_method": "S256",
                "state": state,
                "scope": SCOPE,
            }
        )
        return f"{self.base_url}/auth/authorize?{query}"

    async def _token(self, body: dict[str, Any]) -> Tokens:
        r = await self._post("/auth/token", body)
        if r.status_code >= 500:
            raise SwiggyUnavailable(f"http {r.status_code}")
        if r.status_code >= 400:
            raise SwiggyAuthError("Swiggy sign-in was not accepted.")
        data = r.json()
        access = data.get("access_token")
        if not isinstance(access, str) or not access:
            raise SwiggyAuthError("Swiggy sign-in was not accepted.")
        refresh = data.get("refresh_token")
        return Tokens(
            access_token=access,
            refresh_token=refresh if isinstance(refresh, str) and refresh else None,
            expires_in=int(data.get("expires_in") or 432_000),
        )

    async def exchange(
        self, *, client_id: str, code: str, verifier: str, redirect_uri: str
    ) -> Tokens:
        return await self._token(
            {
                "grant_type": "authorization_code",
                "client_id": client_id,
                "code": code,
                "code_verifier": verifier,
                "redirect_uri": redirect_uri,
            }
        )

    async def refresh(self, refresh_token: str) -> Tokens:
        return await self._token({"grant_type": "refresh_token", "refresh_token": refresh_token})

    # --- Tools -------------------------------------------------------------------------------

    async def call_tool(
        self, server: str, access_token: str, name: str, arguments: dict[str, Any]
    ) -> dict[str, Any]:
        """Call one tool and return its data. Never retries: the caller decides what is safe."""
        r = await self._post(
            f"/{server}",
            {
                "jsonrpc": "2.0",
                "id": secrets.token_hex(8),
                "method": "tools/call",
                "params": {"name": name, "arguments": arguments},
            },
            {
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/json, text/event-stream",
                "MCP-Protocol-Version": PROTOCOL_VERSION,
            },
        )
        if r.status_code in (401, 419):
            raise SwiggyAuthError("Swiggy sign-in has ended.")
        if r.status_code == 429:
            retry = r.headers.get("retry-after", "")
            raise SwiggyError(
                "Swiggy is busy. Try again shortly.",
                retry_after=int(retry) if retry.isdigit() else 30,
            )
        if r.status_code >= 500:
            raise SwiggyUnavailable(f"http {r.status_code}")
        payload = _rpc_payload(r)
        error = payload.get("error")
        if isinstance(error, dict):
            code = error.get("code")
            if code == -32001:
                raise SwiggyAuthError("Swiggy sign-in has ended.")
            if code == -32603:
                raise SwiggyUnavailable("internal error")
            raise SwiggyError(str(error.get("message") or "Swiggy could not do that."))
        if r.status_code >= 400:
            raise SwiggyError("Swiggy could not do that.")
        result = payload.get("result")
        if not isinstance(result, dict):
            raise SwiggyError("Swiggy sent an answer we could not read.")
        return read_tool_data(result)


def _rpc_payload(r: httpx.Response) -> dict[str, Any]:
    """The JSON-RPC message of a reply: plain JSON, or the last ``data:`` line of an SSE body."""
    text = r.text
    if "text/event-stream" in r.headers.get("content-type", ""):
        lines = [ln[5:].strip() for ln in text.splitlines() if ln.startswith("data:")]
        text = lines[-1] if lines else ""
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        if r.status_code >= 400:
            return {}
        raise SwiggyError("Swiggy sent an answer we could not read.") from None
    return payload if isinstance(payload, dict) else {}
