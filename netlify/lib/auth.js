// Validação do ID token do Firebase sem firebase-admin/auth:
// firebase-admin/auth puxa `jose` (ESM puro), que quebra no bundler do Netlify
// com "require() of ES Module .../jose" (502 em produção). O endpoint oficial
// Identity Toolkit do Google valida assinatura, expiração e revogação via fetch.
const FIREBASE_WEB_API_KEY =
  process.env.FIREBASE_WEB_API_KEY || "AIzaSyCG8j-KgPOLIVdTTCmiGtQA7VVT_5ysFM8";
const AUTH_TIMEOUT_MS = 8000;

export async function uidDoToken(idToken) {
  if (!idToken || typeof idToken !== "string") return null;
  const resp = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_WEB_API_KEY}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
      body: JSON.stringify({ idToken }),
    }
  );
  if (!resp.ok) return null;
  const dados = await resp.json();
  return dados?.users?.[0]?.localId || null;
}

export async function extrairUidDoHeader(event) {
  const authHeader =
    event.headers?.authorization || event.headers?.Authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { uid: null, erro: "Cabeçalho Authorization ausente ou inválido." };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return { uid: null, erro: "Token ausente." };
  }
  try {
    const uid = await uidDoToken(idToken);
    if (!uid) {
      return { uid: null, erro: "Usuário não identificado pelo token." };
    }
    return { uid, erro: null };
  } catch {
    return { uid: null, erro: "Não foi possível verificar o token." };
  }
}
