// Disparo diário do Pão Diário para todos os usuários elegíveis.
import { db, enviarPara, executarEmLotes } from "./push.js";
import { getDailyManna } from "../../src/data/dailyManna.js";

function formatarTexto(texto, limite = 150) {
  if (!texto || texto.length <= limite) return texto || "";
  return texto.slice(0, limite - 1).trimEnd() + "…";
}

function dataHojeBrasilia() {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

/**
 * Executa o envio do Pão Diário do dia para usuários que possuem tokens
 * registrados, não desativaram o Pão Diário e ainda não receberam hoje.
 */
export async function executarPaoDiario() {
  const banco = db();
  const manna = getDailyManna();
  const hoje = dataHojeBrasilia();

  const title = `Pão Diário — ${manna.ref}`;
  const body = formatarTexto(manna.text, 150);

  const usersSnap = await banco.collection("users").get();

  let candidatos = 0;
  let enviados = 0;
  let pulados = 0;
  const erros = [];

  await executarEmLotes(usersSnap.docs, 10, async (userDoc) => {
    const uid = userDoc.id;
    const userData = userDoc.data() || {};
    const notif = userData.notif || {};

    if (notif.manna === false) {
      pulados++;
      return;
    }

    if (notif.lastManna === hoje) {
      pulados++;
      return;
    }

    const tokensSnap = await banco.collection(`users/${uid}/pushTokens`).get();
    if (tokensSnap.empty) {
      pulados++;
      return;
    }
    const tokens = tokensSnap.docs.map((d) => d.id);

    candidatos++;

    try {
      const res = await enviarPara(
        uid,
        {
          title,
          body,
          data: {
            tipo: "pao-diario",
            ref: manna.ref,
          },
        },
        tokens
      );

      if (res.enviados > 0) {
        enviados++;
        // Grava só a chave específica (sem spread de `notif`) para evitar lost update
        await banco
          .doc(`users/${uid}`)
          .set({ notif: { lastManna: hoje } }, { merge: true });
      } else if (res.erros && res.erros.length > 0) {
        erros.push({ uid, erros: res.erros });
      }
    } catch (err) {
      erros.push({ uid, erro: err?.message || String(err) });
    }
  });

  return {
    candidatos,
    enviados,
    pulados,
    erros,
  };
}
