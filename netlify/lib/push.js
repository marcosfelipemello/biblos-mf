// Núcleo de envio das notificações do Biblos.
// Roda no Netlify com a chave de serviço do Firebase (variável de ambiente
// FIREBASE_SERVICE_ACCOUNT) — nunca no navegador.
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { getFirestore } from "firebase-admin/firestore";

const CODIGOS_TOKEN_MORTO = [
  "registration-token-not-registered",
  "invalid-registration-token",
  "mismatched-credential",
];

function iniciar() {
  if (!getApps().length) {
    const bruto = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!bruto) throw new Error("FIREBASE_SERVICE_ACCOUNT não configurada.");
    initializeApp({ credential: cert(JSON.parse(bruto)) });
  }
}

export function db() {
  iniciar();
  return getFirestore();
}

/**
 * Processa itens com concorrência limitada para evitar estourar o timeout
 * de funções agendadas sem sobrecarregar Firestore/FCM.
 */
export async function executarEmLotes(itens, concorrencia, fn) {
  const tamanho = Math.max(1, concorrencia);
  for (let i = 0; i < itens.length; i += tamanho) {
    const lote = itens.slice(i, i + tamanho);
    await Promise.allSettled(lote.map(fn));
  }
}

/**
 * Manda uma notificação para todos os aparelhos de um usuário.
 * Aceita `tokensPreLidos` para evitar leitura duplicada de pushTokens quando o
 * chamador já consultou a subcoleção.
 * Token morto nunca ressuscita: quando o FCM diz que o token é inválido ou não
 * está mais registrado, o documento é apagado na hora.
 */
export async function enviarPara(
  uid,
  { title, body, data = {} },
  tokensPreLidos = null
) {
  iniciar();
  const banco = getFirestore();
  let tokens = tokensPreLidos;
  if (!Array.isArray(tokens)) {
    const snap = await banco.collection(`users/${uid}/pushTokens`).get();
    tokens = snap.docs.map((d) => d.id);
  }
  if (tokens.length === 0) return { uid, tokens: 0, enviados: 0, erros: [] };

  const mensagens = getMessaging();
  const resultados = await Promise.all(
    tokens.map(async (token) => {
      try {
        // SÓ `data`, nunca `notification`: quem desenha é apenas o
        // firebase-messaging-sw.js, uma vez, com o ícone do app.
        const dados = { title, body };
        for (const [chave, valor] of Object.entries(data || {})) {
          dados[chave] = String(valor);
        }
        const id = await mensagens.send({
          token,
          data: dados,
          webpush: {
            headers: { Urgency: "high" },
            fcmOptions: { link: "https://biblos.devmf.com.br/" },
          },
        });
        return { token, ok: true, id };
      } catch (err) {
        const codigo = err?.errorInfo?.code || err?.code || String(err);
        if (CODIGOS_TOKEN_MORTO.some((c) => codigo.includes(c))) {
          await banco
            .doc(`users/${uid}/pushTokens/${token}`)
            .delete()
            .catch(() => {});
        }
        return { token, ok: false, codigo, detalhe: err?.message };
      }
    })
  );

  return {
    uid,
    tokens: tokens.length,
    enviados: resultados.filter((r) => r.ok).length,
    erros: resultados.filter((r) => !r.ok),
  };
}
