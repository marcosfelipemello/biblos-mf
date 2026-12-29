// Aviso instantâneo ao parceiro quando o cônjuge conclui a leitura do dia.
//
// Segurança:
// 1. Exige e valida o ID token do Firebase (Authorization: Bearer <token>).
// 2. Valida formato estrito de coupleId e dia (sem path injection).
// 3. Lê couples/{coupleId} no servidor e confirma que o chamador é membro
//    e que o dia informado realmente consta em completions[uid].
// 4. Respeita a preferência do destinatário (notif.couple !== false).
// 5. Guarda anti-spam transacional (antes do envio): bloqueia concorrência,
//    alternância entre dias e disparos repetidos em menos de 60s.
import { db, enviarPara } from "../lib/push.js";
import { extrairUidDoHeader } from "../lib/auth.js";

const COUPLE_ID_RE = /^[A-Z0-9]{8}$/;
const COOLDOWN_MS = 60 * 1000;
const MAX_RECENT_KEYS = 30;

const json = (status, corpo) => ({
  statusCode: status,
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify(corpo, null, 2),
});

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { erro: "Use POST." });

  const { uid, erro } = await extrairUidDoHeader(event);
  if (!uid) {
    return json(401, { erro: erro || "Não autorizado." });
  }

  let coupleId;
  let dia;
  try {
    const parsed = JSON.parse(event.body || "{}");
    coupleId =
      typeof parsed.coupleId === "string" ? parsed.coupleId.trim() : "";
    dia = Number(parsed.dia);
  } catch {
    return json(400, { erro: "Corpo JSON inválido." });
  }

  if (
    !COUPLE_ID_RE.test(coupleId) ||
    !Number.isInteger(dia) ||
    dia < 1 ||
    dia > 1000
  ) {
    return json(400, {
      erro: "Parâmetros coupleId e dia inválidos.",
    });
  }

  const banco = db();

  // Validação no servidor: lê couples/{coupleId}
  const coupleRef = banco.doc(`couples/${coupleId}`);
  const coupleSnap = await coupleRef.get();
  if (!coupleSnap.exists) {
    return json(404, { erro: "Casal não encontrado." });
  }

  const coupleData = coupleSnap.data() || {};
  const members = Array.isArray(coupleData.members) ? coupleData.members : [];

  if (!members.includes(uid)) {
    return json(403, { erro: "Você não é membro deste casal." });
  }

  if (members.length !== 2) {
    return json(400, { erro: "Casal não possui 2 membros ativos." });
  }

  // Confere se o dia realmente consta em completions[uid] no Firestore
  const completions = coupleData.completions || {};
  const minhas = Array.isArray(completions[uid]) ? completions[uid] : [];
  if (!minhas.map(Number).includes(dia)) {
    return json(400, {
      erro: "O dia informado não está marcado como concluído no servidor.",
    });
  }

  const destinatarioUid = members.find((m) => m !== uid);

  // Se o destinatário JÁ concluiu esse dia, não há o que avisar.
  const jaLeu = Array.isArray(completions[destinatarioUid])
    ? completions[destinatarioUid].map(Number).includes(dia)
    : false;
  if (jaLeu) {
    return json(200, { enviado: false, motivo: "destinatario-ja-leu" });
  }

  // Só tenta reservar/enviar se houver tokens registrados
  const tokensSnap = await banco
    .collection(`users/${destinatarioUid}/pushTokens`)
    .get();
  if (tokensSnap.empty) {
    return json(200, { enviado: false, motivo: "sem-tokens" });
  }
  const tokens = tokensSnap.docs.map((d) => d.id);

  // Reserva atômica anti-spam ANTES do envio ao FCM (elimina TOCTOU e alternância de dias)
  const chaveSpam = `${coupleId}:${dia}`;
  const destUserRef = banco.doc(`users/${destinatarioUid}`);
  const agora = Date.now();

  let motivoBloqueio = null;
  try {
    await banco.runTransaction(async (tx) => {
      const destSnap = await tx.get(destUserRef);
      if (!destSnap.exists) {
        motivoBloqueio = "destinatario-inexistente";
        return;
      }

      const destNotif = (destSnap.data() || {}).notif || {};
      if (destNotif.couple === false) {
        motivoBloqueio = "notificacao-desativada";
        return;
      }

      const chavesRecentes = Array.isArray(destNotif.lastParKeys)
        ? destNotif.lastParKeys
        : [];
      if (
        destNotif.lastPar === chaveSpam ||
        chavesRecentes.includes(chaveSpam)
      ) {
        motivoBloqueio = "anti-spam-duplicado";
        return;
      }

      const ultimoEnvio = Number(destNotif.lastParAt) || 0;
      if (agora - ultimoEnvio < COOLDOWN_MS) {
        motivoBloqueio = "anti-spam-cooldown";
        return;
      }

      const novasChaves = [...chavesRecentes, chaveSpam].slice(
        -MAX_RECENT_KEYS
      );
      tx.set(
        destUserRef,
        {
          notif: {
            lastPar: chaveSpam,
            lastParAt: agora,
            lastParKeys: novasChaves,
          },
        },
        { merge: true }
      );
    });
  } catch (err) {
    console.error("[avisar-par] Erro na transação anti-spam:", err);
    return json(500, { erro: "Falha interna ao preparar notificação." });
  }

  if (motivoBloqueio) {
    return json(200, { enviado: false, motivo: motivoBloqueio });
  }

  // Nome do autor da conclusão
  const meuPerfil = coupleData.profiles?.[uid];
  const rawNome =
    typeof meuPerfil === "object" && meuPerfil !== null
      ? meuPerfil.name
      : meuPerfil;
  const nome =
    typeof rawNome === "string" && rawNome.trim() ? rawNome.trim() : "Seu par";

  const title = "Plano de Casal";
  const body = `${nome} concluiu a leitura do Dia ${dia}. Que tal ler também?`;

  try {
    const res = await enviarPara(
      destinatarioUid,
      {
        title,
        body,
        data: {
          tipo: "casal-concluiu",
          coupleId,
          day: String(dia),
          authorUid: uid,
        },
      },
      tokens
    );

    // Devolve só o placar. NUNCA devolver o `res` inteiro (contém tokens de push).
    return json(200, { enviado: res.enviados > 0, aparelhos: res.enviados });
  } catch (err) {
    console.error("[avisar-par] Erro ao enviar push:", err);
    return json(500, { erro: "Falha ao enviar notificação ao parceiro." });
  }
};
