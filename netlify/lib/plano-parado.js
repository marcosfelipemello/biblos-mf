// Disparo de lembrete para usuários com planos de leitura individuais parados.
import { db, enviarPara, executarEmLotes } from "./push.js";
import { getPlan } from "../../src/data/readingPlans.js";

function paraMillis(ts) {
  if (!ts) return null;
  if (typeof ts.toMillis === "function") return ts.toMillis();
  if (typeof ts.toDate === "function") return ts.toDate().getTime();
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === "number") return ts;
  if (typeof ts._seconds === "number") return ts._seconds * 1000;
  const parsed = Date.parse(ts);
  return isNaN(parsed) ? null : parsed;
}

function dataHojeBrasilia() {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Sao_Paulo",
  });
}

function diasEntre(dataStr1, dataStr2) {
  const d1 = new Date(dataStr1 + "T12:00:00Z");
  const d2 = new Date(dataStr2 + "T12:00:00Z");
  return Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
}

/**
 * Executa o envio de lembrete para usuários que iniciaram um plano de leitura
 * e não avançam há mais de 2 dias (48 horas), e cujo plano ainda não acabou.
 */
export async function executarPlanoParado() {
  const banco = db();
  const hoje = dataHojeBrasilia();
  const agora = Date.now();
  const limiteDoisDias = agora - 2 * 24 * 60 * 60 * 1000;

  const usersSnap = await banco.collection("users").get();

  let candidatos = 0;
  let enviados = 0;
  let pulados = 0;
  const erros = [];

  await executarEmLotes(usersSnap.docs, 10, async (userDoc) => {
    const uid = userDoc.id;
    const userData = userDoc.data() || {};
    const notif = userData.notif || {};

    if (notif.plan === false) {
      pulados++;
      return;
    }

    if (notif.lastPlan && diasEntre(notif.lastPlan, hoje) < 2) {
      pulados++;
      return;
    }

    const tokensSnap = await banco.collection(`users/${uid}/pushTokens`).get();
    if (tokensSnap.empty) {
      pulados++;
      return;
    }
    const tokens = tokensSnap.docs.map((d) => d.id);

    const plansSnap = await banco
      .collection(`users/${uid}/planProgress`)
      .get();
    if (plansSnap.empty) {
      pulados++;
      return;
    }

    let planoEscolhido = null;
    let maiorTimestamp = -1;

    for (const planDoc of plansSnap.docs) {
      const planId = planDoc.id;
      const planData = planDoc.data() || {};
      const plan = getPlan(planId);
      if (!plan) continue;
      // O Plano da Salvação tem lembrete diário próprio (salvacao-do-dia, mesmo horário).
      if (planId === "salvacao-30") continue;

      const completedDays = Array.isArray(planData.completedDays)
        ? planData.completedDays
        : [];

      if (completedDays.length >= plan.days) continue;

      const ts = paraMillis(planData.updatedAt || planData.startedAt);
      if (!ts) continue;

      if (ts <= limiteDoisDias && ts > maiorTimestamp) {
        maiorTimestamp = ts;
        planoEscolhido = {
          id: planId,
          title: plan.title,
          currentDay: planData.currentDay || completedDays.length + 1,
        };
      }
    }

    if (!planoEscolhido) {
      pulados++;
      return;
    }

    candidatos++;

    const title = `Plano de Leitura — ${planoEscolhido.title}`;
    const body = `Seu plano "${planoEscolhido.title}" está no Dia ${planoEscolhido.currentDay}. Que tal continuar sua leitura hoje?`;

    try {
      const res = await enviarPara(
        uid,
        {
          title,
          body,
          data: {
            tipo: "plano-parado",
            planId: planoEscolhido.id,
            day: String(planoEscolhido.currentDay),
          },
        },
        tokens
      );

      if (res.enviados > 0) {
        enviados++;
        // Grava só `lastPlan` para evitar sobrescrever `lastSalvation` (mesmo horário)
        await banco
          .doc(`users/${uid}`)
          .set({ notif: { lastPlan: hoje } }, { merge: true });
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
