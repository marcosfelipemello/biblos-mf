// Disparo manual de notificação, só para diagnóstico.
// Protegido por segredo: sem ele, qualquer um na internet mandaria notificação
// para qualquer usuário do app.
import { timingSafeEqual } from "node:crypto";
import { db, enviarPara } from "../lib/push.js";
import { executarPaoDiario } from "../lib/pao-diario.js";
import { executarPlanoParado } from "../lib/plano-parado.js";
import { executarCasalDoDia } from "../lib/casal-do-dia.js";
import { executarSalvacaoDoDia } from "../lib/salvacao-do-dia.js";

const json = (status, corpo) => ({
  statusCode: status,
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify(corpo, null, 2),
});

function segredoValido(recebido, esperado) {
  if (!recebido || !esperado) return false;
  const a = Buffer.from(String(recebido), "utf8");
  const b = Buffer.from(String(esperado), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function uidValido(uid) {
  return (
    typeof uid === "string" &&
    uid.length > 0 &&
    uid.length <= 128 &&
    !uid.includes("/") &&
    !uid.includes("..")
  );
}

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { erro: "Use POST." });

  const segredo = process.env.PUSH_TEST_SECRET;
  const enviado =
    event.headers["x-push-secret"] || event.headers["X-Push-Secret"] || "";
  if (!segredoValido(enviado, segredo)) {
    return json(401, { erro: "Segredo ausente ou errado." });
  }

  let uid, title, body, job;
  try {
    ({ uid, title = "Biblos", body = "Teste de notificação", job } = JSON.parse(
      event.body || "{}"
    ));
  } catch {
    return json(400, { erro: "Corpo inválido." });
  }

  // Diagnóstico: só LÊ. Mostra de qual aparelho veio cada token registrado.
  if (job === "diagnostico") {
    if (!uidValido(uid)) return json(400, { erro: "Informe um uid válido." });
    try {
      const banco = db();
      const userSnap = await banco.doc(`users/${uid}`).get();
      const notif = (userSnap.data() || {}).notif || {};
      const tokensSnap = await banco
        .collection(`users/${uid}/pushTokens`)
        .get();
      return json(200, {
        uid,
        existe: userSnap.exists,
        notif,
        aparelhos: tokensSnap.docs.map((d) => {
          const dados = d.data() || {};
          const criado = dados.createdAt;
          return {
            token: `${d.id.slice(0, 10)}…${d.id.slice(-6)}`,
            criadoEm: criado?.toDate ? criado.toDate().toISOString() : null,
            aparelho: dados.userAgent || "(não registrado)",
          };
        }),
      });
    } catch (err) {
      return json(500, { erro: err?.message });
    }
  }

  if (job === "pao-diario") {
    try {
      const placar = await executarPaoDiario();
      return json(200, { job: "pao-diario", ...placar });
    } catch (err) {
      return json(500, { erro: err?.message, codigo: err?.errorInfo?.code });
    }
  }

  if (job === "plano-parado") {
    try {
      const placar = await executarPlanoParado();
      return json(200, { job: "plano-parado", ...placar });
    } catch (err) {
      return json(500, { erro: err?.message, codigo: err?.errorInfo?.code });
    }
  }

  if (job === "casal-do-dia") {
    try {
      const placar = await executarCasalDoDia();
      return json(200, { job: "casal-do-dia", ...placar });
    } catch (err) {
      return json(500, { erro: err?.message, codigo: err?.errorInfo?.code });
    }
  }

  if (job === "salvacao-do-dia") {
    try {
      const placar = await executarSalvacaoDoDia();
      return json(200, { job: "salvacao-do-dia", ...placar });
    } catch (err) {
      return json(500, { erro: err?.message, codigo: err?.errorInfo?.code });
    }
  }

  if (!uidValido(uid)) return json(400, { erro: "Informe um uid válido ou job." });

  try {
    return json(200, await enviarPara(uid, { title, body }));
  } catch (err) {
    return json(500, { erro: err?.message, codigo: err?.errorInfo?.code });
  }
};
