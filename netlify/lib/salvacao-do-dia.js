// Disparo diário do Plano da Salvação para usuários com o plano em andamento.
import { db, enviarPara, executarEmLotes } from "./push.js";
import { PLANO_SALVACAO } from "../../src/data/planoSalvacao.js";

export function paraMillis(ts) {
  if (!ts) return null;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.toDate === "function") return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number") return ts;
  if (typeof ts._seconds === "number") return ts._seconds * 1000;
  if (typeof ts.seconds === "number") return ts.seconds * 1000;
  const parsed = Date.parse(ts);
  return isNaN(parsed) ? null : parsed;
}

export function dataBrasilia(ts) {
  if (!ts) return null;
  if (typeof ts === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ts.trim())) {
    return ts.trim();
  }
  const ms = paraMillis(ts);
  if (!ms) return null;
  return new Date(ms).toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

export function dataHojeBrasilia() {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

/**
 * Função pura que determina a mensagem de notificação do Plano da Salvação.
 */
export function decidirMensagemSalvacao({
  planData,
  plan = PLANO_SALVACAO,
  hoje = dataHojeBrasilia(),
}) {
  if (!planData) return null;

  const totalDias = plan?.days || 30;
  const completed = Array.isArray(planData.completedDays)
    ? planData.completedDays.map(Number)
    : [];

  if (completed.length >= totalDias) {
    return null;
  }

  const currentDay = Number(planData.currentDay) || 1;

  if (currentDay < 1 || currentDay > totalDias) {
    return null;
  }

  if (completed.includes(currentDay)) {
    return null;
  }

  if (completed.length > 0 && planData.updatedAt) {
    const dataUpdate = dataBrasilia(planData.updatedAt);
    if (dataUpdate === hoje) {
      return null;
    }
  }

  const schedule = plan?.schedule || [];
  const item =
    schedule[currentDay - 1] ||
    schedule.find((d) => Number(d.day) === currentDay);

  const diaTitulo = item?.titulo || "";

  return {
    title: `Plano da Salvação — Dia ${currentDay}`,
    body: diaTitulo,
    data: {
      tipo: "salvacao-do-dia",
      planId: plan?.id || "salvacao-30",
      day: String(currentDay),
      url: "https://biblos.devmf.com.br/",
    },
  };
}

/**
 * Executa o envio do lembrete do Plano da Salvação para usuários elegíveis.
 */
export async function executarSalvacaoDoDia() {
  const banco = db();
  const hoje = dataHojeBrasilia();

  const usersSnap = await banco.collection("users").get();

  let candidatos = 0;
  let enviados = 0;
  let pulados = 0;
  const erros = [];

  await executarEmLotes(usersSnap.docs, 10, async (userDoc) => {
    const uid = userDoc.id;
    const userData = userDoc.data() || {};
    const notif = userData.notif || {};

    if (notif.salvation === false || notif.plan === false) {
      pulados++;
      return;
    }

    if (notif.lastSalvation === hoje) {
      pulados++;
      return;
    }

    const tokensSnap = await banco.collection(`users/${uid}/pushTokens`).get();
    if (tokensSnap.empty) {
      pulados++;
      return;
    }
    const tokens = tokensSnap.docs.map((d) => d.id);

    const planSnap = await banco
      .doc(`users/${uid}/planProgress/salvacao-30`)
      .get();
    if (!planSnap.exists) {
      pulados++;
      return;
    }

    const planData = planSnap.data() || {};
    const msg = decidirMensagemSalvacao({
      planData,
      plan: PLANO_SALVACAO,
      hoje,
    });

    if (!msg) {
      pulados++;
      return;
    }

    candidatos++;

    try {
      const res = await enviarPara(
        uid,
        {
          title: msg.title,
          body: msg.body,
          data: msg.data,
        },
        tokens
      );

      if (res.enviados > 0) {
        enviados++;
        // Grava só `lastSalvation` para evitar sobrescrever `lastPlan` (mesmo horário)
        await banco
          .doc(`users/${uid}`)
          .set({ notif: { lastSalvation: hoje } }, { merge: true });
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
