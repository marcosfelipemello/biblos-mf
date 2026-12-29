// Testes de regressão das correções de integridade de dados, fuso e validação.
// Execução: node test_audit_fixes.js
import assert from "node:assert";
import fs from "node:fs";
import { KNOWLEDGE_BASE } from "./src/data/knowledgeBase.js";
import { BOOK_NAMES } from "./src/data/bibleBookNames.js";
import { getDailyManna } from "./src/data/dailyManna.js";
import { handler as chatHandler } from "./netlify/functions/chat.js";
import { handler as avisarParHandler } from "./netlify/functions/avisar-par.js";
import { handler as pushTesteHandler } from "./netlify/functions/push-teste.js";

const bible = JSON.parse(
  fs.readFileSync("./src/data/bible.json", "utf8").replace(/^\uFEFF/, "")
);
const NAME_TO_ABBREV = Object.entries(BOOK_NAMES).reduce((acc, [a, n]) => {
  acc[n.toLowerCase()] = a;
  return acc;
}, {});

// 1. knowledgeBase: sem IDs duplicados, sem entidade oca, sem regex quebrada, sem origin_ref inválida
{
  const ents = KNOWLEDGE_BASE.entities;
  const seen = new Set();
  const tiposSuportados = new Set([
    "person",
    "place",
    "parable",
    "abstract",
    "symbol",
    "artifact",
    "object",
    "term",
    "group",
  ]);

  for (const e of ents) {
    assert.ok(e.id && typeof e.id === "string", `Entidade sem id: ${JSON.stringify(e)}`);
    assert.ok(!seen.has(e.id), `ID duplicado em knowledgeBase: ${e.id}`);
    seen.add(e.id);
    assert.ok(e.name && typeof e.name === "string", `Entidade sem name: ${e.id}`);
    assert.ok(e.description && typeof e.description === "string", `Entidade sem description: ${e.id}`);
    assert.ok(tiposSuportados.has(e.type), `Tipo não mapeado no Atlas: ${e.type} (${e.id})`);

    if (e.search_term && e.search_term.startsWith("regex:")) {
      const raw = e.search_term.slice(6).trim();
      assert.ok(raw.length <= 200, `Regex > 200 chars: ${e.id}`);
      assert.doesNotThrow(() => new RegExp(raw, "iu"), `Regex inválida em ${e.id}`);
    }

    if (e.origin_ref) {
      const m = e.origin_ref.match(/^(.+?)\s+(\d+):(\d+)$/);
      assert.ok(m, `origin_ref fora do padrão em ${e.id}: ${e.origin_ref}`);
      const [, book, chStr, vStr] = m;
      const ab = NAME_TO_ABBREV[book.toLowerCase()];
      assert.ok(ab, `Livro inválido em origin_ref de ${e.id}: ${book}`);
      const bd = bible.find((b) => b.abbrev === ab);
      const ch = bd?.chapters[parseInt(chStr, 10) - 1];
      assert.ok(ch && ch[parseInt(vStr, 10) - 1], `Versículo inexistente em ${e.id}: ${e.origin_ref}`);
    }
  }
}

// 2. getDailyManna: mesma resposta para o mesmo dia em Brasília independente de estar em 23:30 BRT (02:30 UTC do dia seguinte)
{
  const manhaBr = new Date("2026-11-09T12:00:00Z"); // 09:00 BRT de 09/11
  const noiteBr = new Date("2026-11-10T02:30:00Z"); // 23:30 BRT de 09/11
  const diaSeguinteBr = new Date("2026-11-10T03:05:00Z"); // 00:05 BRT de 10/11

  assert.deepStrictEqual(
    getDailyManna(manhaBr),
    getDailyManna(noiteBr),
    "getDailyManna deve retornar o mesmo versículo durante todo o dia em Brasília"
  );
  assert.notDeepStrictEqual(
    getDailyManna(noiteBr),
    getDailyManna(diaSeguinteBr),
    "getDailyManna deve virar à meia-noite de Brasília"
  );
}

// 3. chat.js exige Authorization Bearer (bloqueia chamadas sem sessão)
{
  const prevKey = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "dummy-test-key";
  try {
    const res = await chatHandler({
      httpMethod: "POST",
      headers: {},
      body: JSON.stringify({ messages: [{ role: "user", text: "Olá" }] }),
    });
    assert.strictEqual(res.statusCode, 401, "chat.js deve exigir Bearer token");
  } finally {
    if (prevKey === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = prevKey;
  }
}

// 4. avisar-par.js rejeita Authorization ausente antes de tocar no Firestore
{
  const res = await avisarParHandler({
    httpMethod: "POST",
    headers: {},
    body: JSON.stringify({ coupleId: "../users/vitima", dia: 1 }),
  });
  assert.strictEqual(res.statusCode, 401, "avisar-par.js deve exigir Bearer token");
}

// 5. push-teste.js rejeita segredo ausente/errado e uid com path traversal
{
  const prevSecret = process.env.PUSH_TEST_SECRET;
  process.env.PUSH_TEST_SECRET = "segredo-super-teste";
  try {
    const res401 = await pushTesteHandler({
      httpMethod: "POST",
      headers: { "x-push-secret": "errado" },
      body: JSON.stringify({ job: "diagnostico", uid: "abc" }),
    });
    assert.strictEqual(res401.statusCode, 401);

    const res400 = await pushTesteHandler({
      httpMethod: "POST",
      headers: { "x-push-secret": "segredo-super-teste" },
      body: JSON.stringify({ job: "diagnostico", uid: "a/b/c" }),
    });
    assert.strictEqual(res400.statusCode, 400, "uid com '/' deve ser rejeitado");
  } finally {
    if (prevSecret === undefined) delete process.env.PUSH_TEST_SECRET;
    else process.env.PUSH_TEST_SECRET = prevSecret;
  }
}

console.log("ok — todos os testes de regressão da auditoria passaram");
