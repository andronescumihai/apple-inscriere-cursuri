import { ApiError } from "../domain/errors.js";

const BEARER_PATTERN = /^Bearer ([A-Za-z0-9_-]{43})$/i;

function unauthenticated(response) {
  response.set("WWW-Authenticate", "Bearer");
  return response.status(401).json({ error: { code: "authentication_required", message: "Autentificare necesară" } });
}

export function createAuthenticate(authService, now) {
  return async function authenticate(request, response, next) {
    const match = BEARER_PATTERN.exec(request.get("Authorization") ?? "");
    if (!match) return unauthenticated(response);
    const session = await authService.authenticate(match[1], now());
    if (!session) return unauthenticated(response);
    request.principal = session.principal;
    request.tokenId = session.tokenId;
    next();
  };
}

export function requireRole(role) {
  return function checkRole(request, _response, next) {
    if (request.principal?.role !== role) {
      return next(new ApiError(403, "forbidden", "Nu ai dreptul să faci această operație"));
    }
    next();
  };
}
