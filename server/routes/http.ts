import { defaultPairingAuth, PAIRING_HEADER } from "../storage/pairingAuth.ts";

export function buildCorsHeaders(req: Request): HeadersInit {
  const origin = req.headers.get("origin");
  if (!origin) return {};
  if (defaultPairingAuth.isLocalUiOrigin(req) || defaultPairingAuth.isAllowedExtensionOrigin(origin)) {
    return {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": `Content-Type, ${PAIRING_HEADER}`,
      "Vary": "Origin",
    };
  }
  return {};
}

export function jsonOk(data: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(req ? buildCorsHeaders(req) : {}),
    },
  });
}

export function jsonError(message: string, status = 400, req?: Request): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...(req ? buildCorsHeaders(req) : {}),
    },
  });
}

export function requireAuthorizedCaller(req: Request): Response | null {
  const origin = req.headers.get("origin");
  if (!origin && !req.headers.has(PAIRING_HEADER)) {
    // Same-machine curl/tests with no cross-origin Origin header
    return null;
  }
  if (origin && defaultPairingAuth.isLocalUiOrigin(req) && !req.headers.has(PAIRING_HEADER)) {
    // Local React UI hosted on http://127.0.0.1:<port>
    return null;
  }
  if (defaultPairingAuth.verifyHeaderKey(req)) {
    return null;
  }
  return jsonError(
    "Unauthorized: missing or invalid X-Jira-Controller-Key pairing key.",
    401,
    req,
  );
}

export async function parseJsonBody<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new Error("Invalid JSON request body.");
  }
}
