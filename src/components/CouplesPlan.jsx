import React, { useState, useEffect } from "react";
import {
  ArrowLeft,
  Heart,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Copy,
  Users,
  Clock,
  HandHeart,
  Edit3,
  LogOut,
  Sparkles,
} from "lucide-react";
import {
  loadDay,
  totalDays,
  PHASES,
  TRACKS,
  DEFAULT_TRACK,
  COUPLES_PLAN,
} from "../data/couplesPlan";
import { useCouple } from "../hooks/useCouple";
import { usePrayers } from "../hooks/usePrayers";
import { useJournal } from "../hooks/useJournal";

/** Como chamar a outra pessoa: o plano roda para noivos e para casados. */
const par = (track) => (track === "noivos" ? "noivo(a)" : "cônjuge");

export default function CouplesPlan({
  user,
  onBack,
  goToBibleReference,
  backHandlerRef,
}) {
  const c = useCouple(user);
  const total = totalDays();
  // O dia da tela é o de quem está lendo (`myDay`), não o do casal: os dois
  // compartilham o progresso, mas cada um navega no próprio ritmo.
  const day = Math.min(c.myDay, total);
  const [hoje, setHoje] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  // Carrega só a fase que contém este dia, na trilha do casal — não o plano
  // inteiro. Trocar de trilha recarrega o mesmo dia com o outro devocional.
  useEffect(() => {
    if (!c.couple) return;
    let atual = true;
    loadDay(day, c.track)
      .then((d) => {
        if (atual) {
          setLoadError(false);
          setHoje(d);
        }
      })
      .catch((err) => {
        console.error("Erro ao carregar dia do plano de casal:", err);
        if (atual) setLoadError(true);
      });
    return () => {
      atual = false;
    };
  }, [day, c.track, c.couple, retryCount]);

  if (c.loading) return <Splash />;
  if (!c.couple) return <Onboarding onBack={onBack} {...c} />;
  if (loadError && !hoje) {
    return (
      <div className="fixed inset-0 lg:left-[var(--sidebar-w,18rem)] z-[100] bg-white flex flex-col items-center justify-center p-6 text-center gap-4" data-lenis-prevent>
        <p className="text-slate-700 font-bold">Não foi possível carregar o dia {day}.</p>
        <p className="text-xs text-slate-400">Verifique sua conexão e tente novamente.</p>
        <div className="flex gap-3">
          <button
            onClick={onBack}
            className="px-4 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold lg:cursor-pointer"
          >
            Voltar
          </button>
          <button
            onClick={() => {
              setLoadError(false);
              setRetryCount((n) => n + 1);
            }}
            className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold lg:cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }
  if (!hoje) return <Splash />;

  return (
    <DayView
      user={user}
      hoje={hoje}
      day={day}
      total={total}
      onBack={onBack}
      goToBibleReference={goToBibleReference}
      backHandlerRef={backHandlerRef}
      {...c}
    />
  );
}

function Splash() {
  return (
    <div className="fixed inset-0 lg:left-[var(--sidebar-w,18rem)] z-[100] bg-white flex items-center justify-center" data-lenis-prevent>
      <div className="w-10 h-10 border-4 border-slate-200 border-t-rose-500 rounded-full animate-spin" />
    </div>
  );
}

// ======== CONVITE / PAREAMENTO ========
function Onboarding({ onBack, createCouple, joinCouple, error }) {
  const [mode, setMode] = useState(null); // null | 'entrar'
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const handleCreate = async (escolhida) => {
    if (busy) return;
    setBusy(true);
    try {
      await createCouple(escolhida);
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await joinCouple(input);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 lg:left-[var(--sidebar-w,18rem)] z-[100] bg-white lg:bg-slate-50 overflow-y-auto animate-slide-up lg:flex lg:items-center lg:justify-center" data-lenis-prevent>
      <div className="sticky top-0 bg-white/90 backdrop-blur-md px-6 py-4 flex items-center gap-3 z-10 lg:hidden">
        <button
          onClick={onBack}
          className="p-2 -ml-2 rounded-full hover:bg-slate-100 text-slate-500"
        >
          <ArrowLeft size={22} />
        </button>
      </div>

      <div className="px-6 pb-32 text-center lg:bg-white lg:p-10 lg:rounded-3xl lg:border lg:border-slate-100 lg:shadow-xl lg:max-w-md lg:mx-auto lg:pb-10 relative">
        <button
          onClick={onBack}
          className="hidden lg:flex absolute top-6 left-6 p-2 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors lg:cursor-pointer"
          title="Voltar"
        >
          <ArrowLeft size={20} />
        </button>
        <div className="w-20 h-20 rounded-3xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-6">
          <Heart size={36} fill="currentColor" />
        </div>
        <h2 className="text-2xl font-serif font-bold text-slate-800 mb-2">
          {COUPLES_PLAN.title}
        </h2>
        <p className="text-slate-500 mb-8 leading-relaxed max-w-xs mx-auto">
          Cada dia traz a leitura, um devocional sobre ela e um motivo de oração
          para vocês dois.
        </p>

        {mode === "entrar" ? (
          <form onSubmit={handleJoin} className="space-y-3">
            <input
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value.toUpperCase())}
              placeholder="CÓDIGO"
              maxLength={8}
              className="w-full text-center text-2xl font-mono tracking-[0.2em] py-4 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-rose-200 uppercase"
            />
            {error && (
              <p className="text-xs text-red-500 font-medium">{error}</p>
            )}
            <button
              type="submit"
              disabled={input.length < 8 || busy}
              className="w-full py-4 bg-slate-900 text-white rounded-2xl font-bold disabled:opacity-40 active:scale-95 transition-all lg:cursor-pointer"
            >
              {busy ? "Entrando..." : "Entrar no plano"}
            </button>
            <button
              type="button"
              onClick={() => setMode(null)}
              className="text-xs text-slate-400 font-medium py-2 lg:cursor-pointer"
            >
              Voltar
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            {/* A escolha da trilha é o próprio botão de criar: um toque em vez
                de escolher e depois confirmar. */}
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
              Vocês são
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => handleCreate("noivos")}
                disabled={busy}
                className="py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-bold shadow-xl shadow-slate-900/10 active:scale-95 transition-all disabled:opacity-50 lg:cursor-pointer"
              >
                {busy ? "..." : "Noivos"}
              </button>
              <button
                onClick={() => handleCreate("casados")}
                disabled={busy}
                className="py-4 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl font-bold shadow-xl shadow-slate-900/10 active:scale-95 transition-all disabled:opacity-50 lg:cursor-pointer"
              >
                {busy ? "..." : "Casados"}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              As leituras são as mesmas; o devocional é escrito para a fase de
              vocês. Depois do casamento vocês trocam, sem perder o progresso.
            </p>
            <button
              onClick={() => setMode("entrar")}
              className="w-full py-4 bg-white border border-slate-200 text-slate-600 rounded-2xl font-bold hover:bg-slate-50 active:scale-95 transition-all lg:cursor-pointer"
            >
              Tenho um código
            </button>
            <p className="text-[11px] text-slate-400 mt-4 leading-relaxed">
              Um de vocês cria e envia o código ao outro. Cada um usa a própria
              conta, e o progresso é compartilhado.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// ======== O DIA ========
function DayView({
  user,
  hoje,
  day,
  total,
  couple,
  onBack,
  goToBibleReference,
  backHandlerRef,
  completeDay,
  uncompleteDay,
  goToDay,
  leaveCouple,
  saveNote,
  isPaired,
  partnerUid,
  partnerName,
  track,
  setTrack,
}) {
  const [sent, setSent] = useState(null);
  const [savingNote, setSavingNote] = useState(false);
  const [sendingPrayer, setSendingPrayer] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  // Rascunho da reflexão: { day, text }. Guardar o dia junto faz virar o dia
  // fechar o editor sem precisar de efeito.
  const [rascunho, setRascunho] = useState(null);
  const [abertos, setAbertos] = useState(() => new Set());
  const [verRoteiro, setVerRoteiro] = useState(false);
  const { addPrayer } = usePrayers(user);
  const { addEntry } = useJournal(user);

  useEffect(() => {
    if (!backHandlerRef) return;
    backHandlerRef.current = () => {
      if (verRoteiro) {
        setVerRoteiro(false);
        return true;
      }
      onBack();
      return true;
    };
    return () => {
      if (backHandlerRef) backHandlerRef.current = null;
    };
  }, [backHandlerRef, verRoteiro, onBack]);

  // Devocional e oração começam fechados para não entregar a interpretação
  // antes da leitura. A chave inclui o dia, então virar o dia fecha tudo de
  // novo sem precisar de efeito.
  const estaAberto = (id) => abertos.has(`${day}-${id}`);
  const alternar = (id) =>
    setAbertos((prev) => {
      const next = new Set(prev);
      const key = `${day}-${id}`;
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const editando = rascunho?.day === day ? rascunho.text : null;

  const minhaNota = couple.notes?.[day]?.[user.uid] || "";
  const notaDoParceiro = partnerUid
    ? couple.notes?.[day]?.[partnerUid] || ""
    : "";

  const minhas = couple.completions?.[user.uid] || [];
  const doParceiro = partnerUid ? couple.completions?.[partnerUid] || [] : [];
  const euMarquei = minhas.includes(day);
  const parceiroMarcou = doParceiro.includes(day);

  const fimDaFase = hoje.startDay + hoje.phase.dayCount - 1;
  const concluidosNaFase = minhas.filter(
    (d) => d >= hoje.startDay && d <= fimDaFase
  ).length;
  const pctFase = Math.round((concluidosNaFase / hoje.phase.dayCount) * 100);

  const enviarOracao = async () => {
    if (sendingPrayer) return;
    setSendingPrayer(true);
    try {
      await addPrayer(hoje.prayer);
      setSent("oracao");
      setTimeout(() => setSent(null), 2500);
    } catch (err) {
      console.error("Oração do casal:", err);
      setSent("erro-oracao");
    } finally {
      setSendingPrayer(false);
    }
  };

  const salvarNota = async () => {
    if (savingNote) return;
    const texto = editando.trim();
    if (!texto) return;
    setSavingNote(true);
    try {
      await saveNote(day, texto);
      // Cópia no diário pessoal só na primeira vez — editar não deve gerar
      // uma nota nova a cada salvamento.
      if (!minhaNota)
        await addEntry(
          `${hoje.devotional}\n\n---\n\nNossa reflexão:\n${texto}`,
          `Dia ${day} — ${hoje.theme}`.slice(0, 199)
        );
      setRascunho(null);
      setSent("devocional");
      setTimeout(() => setSent(null), 2500);
    } catch (err) {
      console.error("Reflexão do casal:", err);
      setSent("erro");
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="fixed inset-0 lg:left-[var(--sidebar-w,18rem)] z-[100] bg-slate-50 overflow-y-auto animate-slide-up" data-lenis-prevent>
      {/* Cabeçalho */}
      <div className="sticky top-0 bg-white/90 backdrop-blur-md px-6 py-4 border-b border-slate-200/50 z-10 lg:px-10 lg:py-5">
        <div className="flex items-center gap-3 lg:max-w-5xl lg:mx-auto">
          <button
            onClick={onBack}
            className="p-2 -ml-2 rounded-full hover:bg-slate-100 text-slate-500 lg:cursor-pointer"
          >
            <ArrowLeft size={22} />
          </button>
          <button
            onClick={() => setVerRoteiro(true)}
            className="flex-1 min-w-0 text-left group lg:cursor-pointer"
          >
            <h2 className="text-base lg:text-xl font-bold text-slate-800 truncate group-hover:text-rose-600 transition-colors">
              {hoje.phase.title}
            </h2>
            <p className="text-[10px] lg:text-xs font-bold uppercase tracking-wider text-rose-500">
              Dia {hoje.dayInPhase} de {hoje.phase.dayCount} • ver roteiro
            </p>
          </button>
          <button
            onClick={async () => {
              if (!window.confirm("Sair do plano do casal?")) return;
              try {
                await leaveCouple();
              } catch (err) {
                console.error("Erro ao sair do casal:", err);
                setSent("erro");
              }
            }}
            className="p-2 rounded-full hover:bg-slate-100 text-slate-300 hover:text-slate-500 lg:cursor-pointer"
            title="Sair do plano"
          >
            <LogOut size={16} />
          </button>
        </div>

        {/* Progresso da fase em destaque; o geral fica discreto, senão
            "dia 3 de 695" desanima antes de começar. */}
        <div className="mt-3 lg:max-w-5xl lg:mx-auto">
          <div className="h-1.5 lg:h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-rose-500 rounded-full transition-all duration-500"
              style={{ width: `${pctFase}%` }}
            />
          </div>
          <p className="text-[10px] lg:text-xs text-slate-400 mt-1 font-medium">
            {concluidosNaFase} de {hoje.phase.dayCount} dias nesta fase
            <span className="text-slate-300">
              {" "}
              • {minhas.length}/{total} no total
            </span>
          </p>
        </div>
      </div>

      {verRoteiro && (
        <Roteiro
          atual={hoje.phaseIndex}
          concluidos={minhas}
          track={track}
          setTrack={setTrack}
          onClose={() => setVerRoteiro(false)}
        />
      )}

      <div className="p-6 pb-32 lg:max-w-5xl lg:mx-auto lg:p-10 lg:pb-24">
        {/* Aguardando o par */}
        {!isPaired && (
          <div className="bg-amber-50 border border-amber-100 rounded-2xl p-4 mb-6 flex items-start gap-3">
            <Users size={18} className="text-amber-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-amber-900">
                Aguardando seu {par(track)}
              </p>
              <p className="text-xs text-amber-700/80 mt-0.5 leading-relaxed">
                Envie o código{" "}
                <span className="font-mono font-bold tracking-wider">
                  {couple.id}
                </span>
                . Você já pode começar a leitura.
              </p>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(couple.id).catch(() => {});
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-amber-800 bg-amber-100/80 hover:bg-amber-200/80 px-3 py-1.5 rounded-full transition-colors lg:cursor-pointer"
              >
                {copiedCode ? <Check size={13} /> : <Copy size={13} />}
                {copiedCode ? "Código copiado" : "Copiar código"}
              </button>
            </div>
          </div>
        )}

        {/* Navegação */}
        <div className="flex items-center justify-between mb-6 lg:mb-8 lg:max-w-md lg:mx-auto">
          <button
            onClick={() => goToDay(day - 1)}
            disabled={day === 1}
            className="p-2 lg:p-3 rounded-full bg-white border border-slate-200 disabled:opacity-30 hover:bg-slate-50 transition-all lg:cursor-pointer"
          >
            <ChevronLeft size={18} className="text-slate-600" />
          </button>
          <span className="text-[10px] lg:text-xs font-bold uppercase tracking-widest text-rose-600">
            Dia {day} de {total}
          </span>
          <button
            onClick={() => goToDay(day + 1)}
            disabled={day === total}
            className="p-2 lg:p-3 rounded-full bg-white border border-slate-200 disabled:opacity-30 hover:bg-slate-50 transition-all lg:cursor-pointer"
          >
            <ChevronRight size={18} className="text-slate-600" />
          </button>
        </div>

        {/* Layout em duas colunas no desktop: Leitura à esquerda, Devocional/Oração à direita */}
        <div className="lg:grid lg:grid-cols-2 lg:gap-8 lg:items-start">
          <div>
            <h1 className="text-2xl lg:text-3xl font-serif font-bold text-slate-800 text-center lg:text-left mb-8 leading-tight">
              {hoje.theme}
            </h1>

            {/* 1. LEITURA */}
            <Section
              icon={<BookOpen size={16} className="text-amber-500" />}
              label="Leitura"
            />
            <div className="space-y-2 mb-8">
              {hoje.readings.map((ref) => (
                <button
                  key={ref}
                  onClick={() =>
                    goToBibleReference(ref, {
                      label: `Plano para Casais · Dia ${day}`,
                      isPlan: true,
                    })
                  }
                  className="w-full bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-3 hover:border-amber-200 hover:shadow-md transition-all group text-left active:scale-[0.98] lg:cursor-pointer"
                >
                  <span className="font-serif font-bold text-slate-700 flex-1 lg:text-lg">
                    {ref}
                  </span>
                  <ChevronRight
                    size={16}
                    className="text-slate-300 group-hover:text-amber-500 group-hover:translate-x-1 transition-all"
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="lg:mt-0">
            {/* 2. DEVOCIONAL */}
            <Collapsible
              icon={<Heart size={16} className="text-rose-500" />}
              label="Devocional"
              open={estaAberto("devocional")}
              onToggle={() => alternar("devocional")}
            >
              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm mb-3">
                <p className="text-[15px] leading-relaxed text-slate-700 font-serif whitespace-pre-line">
                  {hoje.devotional}
                </p>
              </div>

              {notaDoParceiro && (
                <div className="bg-rose-50 rounded-2xl p-5 border border-rose-100 mb-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-rose-400 mb-2">
                    Reflexão de {partnerName}
                  </p>
                  <p className="text-[15px] leading-relaxed text-rose-900 whitespace-pre-line">
                    {notaDoParceiro}
                  </p>
                </div>
              )}

              {minhaNota && editando === null && (
                <div className="bg-white rounded-2xl p-5 border border-rose-100 mb-3">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-rose-400 mb-2">
                    Sua reflexão
                  </p>
                  <p className="text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
                    {minhaNota}
                  </p>
                </div>
              )}

              {editando === null ? (
                <button
                  onClick={() => {
                    setSent(null);
                    setRascunho({ day, text: minhaNota });
                  }}
                  className="w-full py-3 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold flex items-center justify-center gap-2 hover:bg-slate-50 active:scale-95 transition-all lg:cursor-pointer"
                >
                  <Edit3 size={14} />
                  {sent === "devocional"
                    ? "Reflexão salva"
                    : minhaNota
                      ? "Editar nossa reflexão"
                      : "Escrever nossa reflexão"}
                </button>
              ) : (
                <div className="bg-white rounded-2xl p-4 border border-rose-200 shadow-sm">
                  <textarea
                    autoFocus
                    rows={5}
                    maxLength={2000}
                    value={editando}
                    onChange={(e) => setRascunho({ day, text: e.target.value })}
                    placeholder="O que essa leitura falou com vocês hoje?"
                    className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-slate-700 outline-none placeholder:text-slate-300"
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => setRascunho(null)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-400 hover:text-slate-600 lg:cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      onClick={salvarNota}
                      disabled={!editando.trim() || savingNote}
                      className="flex-1 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold hover:bg-rose-600 disabled:opacity-40 active:scale-95 transition-all lg:cursor-pointer"
                    >
                      {savingNote ? "Salvando..." : "Salvar reflexão"}
                    </button>
                  </div>
                </div>
              )}

              {sent === "erro" && (
                <p className="text-xs font-bold text-red-500 mt-2 text-center">
                  Não deu para salvar. Tente de novo.
                </p>
              )}
            </Collapsible>

            {/* 3. ORAÇÃO */}
            <Collapsible
              icon={<HandHeart size={16} className="text-purple-500" />}
              label="Motivo de oração"
              open={estaAberto("oracao")}
              onToggle={() => alternar("oracao")}
            >
              <div className="bg-purple-50 rounded-2xl p-5 border border-purple-100 mb-3">
                <p className="text-[15px] leading-relaxed text-purple-900 font-serif italic">
                  {hoje.prayer}
                </p>
              </div>
              <button
                onClick={enviarOracao}
                disabled={sendingPrayer}
                className="w-full py-3 rounded-xl border border-purple-200 bg-white text-purple-600 text-xs font-bold flex items-center justify-center gap-2 hover:bg-purple-50 disabled:opacity-50 active:scale-95 transition-all lg:cursor-pointer"
              >
                <HandHeart size={14} />
                {sent === "oracao"
                  ? "Adicionado aos Motivos de Oração"
                  : sent === "erro-oracao"
                    ? "Erro ao salvar. Tente de novo."
                    : sendingPrayer
                      ? "Salvando..."
                      : "Adicionar aos meus motivos de oração"}
              </button>
            </Collapsible>

            {/* 4. AÇÃO — opcional, só nos dias que trazem uma proposta concreta */}
            {hoje.action && (
              <Collapsible
                icon={<Sparkles size={16} className="text-emerald-500" />}
                label="Ação de hoje"
                open={estaAberto("acao")}
                onToggle={() => alternar("acao")}
              >
                <div className="bg-emerald-50 rounded-2xl p-5 border border-emerald-100">
                  <p className="text-[15px] leading-relaxed text-emerald-900">
                    {hoje.action}
                  </p>
                </div>
              </Collapsible>
            )}

            {/* Conclusão */}
            <button
              onClick={() => completeDay(day, total)}
              disabled={euMarquei}
              className={`w-full py-4 rounded-2xl font-bold transition-all active:scale-95 flex items-center justify-center gap-2 lg:cursor-pointer ${
                euMarquei
                  ? "bg-emerald-50 text-emerald-600 border border-emerald-100"
                  : "bg-slate-900 text-white hover:bg-slate-800 shadow-lg shadow-slate-900/10"
              }`}
            >
              {euMarquei ? (
                <>
                  <Check size={20} /> Você concluiu
                </>
              ) : (
                "Marcar como concluído"
              )}
            </button>

            {/* Marcar sem querer é fácil e acontece. Desfazer fica discreto para
                não competir com o botão principal, mas existe sempre. */}
            {euMarquei && (
              <button
                onClick={() => uncompleteDay(day)}
                className="w-full mt-2 py-2 text-xs font-bold text-slate-400 hover:text-slate-600 lg:cursor-pointer"
              >
                Desfazer
              </button>
            )}

            {isPaired && (
              <div className="mt-4 flex items-center justify-center gap-2 text-xs font-medium">
                {parceiroMarcou ? (
                  <>
                    <Check size={14} className="text-emerald-500" />
                    <span className="text-emerald-600">
                      {partnerName} também concluiu
                    </span>
                  </>
                ) : (
                  <>
                    <Clock size={14} className="text-slate-400" />
                    <span className="text-slate-400">
                      Aguardando {partnerName}
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Concluir não muda a página sozinho: quem terminou o dia decide
                quando ir para o próximo, e o toque do outro nunca vira a página
                de ninguém. */}
            {euMarquei && day < total && (
              <button
                onClick={() => goToDay(day + 1)}
                className="w-full mt-3 py-3 text-xs font-bold text-slate-400 hover:text-slate-600 lg:cursor-pointer"
              >
                {isPaired && !parceiroMarcou
                  ? "Avançar mesmo assim →"
                  : `Ir para o dia ${day + 1} →`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ icon, label }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      {icon}
      <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest">
        {label}
      </h3>
    </div>
  );
}

/** Roteiro das fases: onde o casal está e o que vem pela frente. */
function Roteiro({ atual, concluidos, track, setTrack, onClose }) {
  const outra = track === "noivos" ? "casados" : "noivos";
  const linhas = PHASES.map((p, i) => {
    const de = PHASES.slice(0, i).reduce((n, x) => n + x.dayCount, 1);
    const ate = de + p.dayCount - 1;
    const feitos = concluidos.filter((d) => d >= de && d <= ate).length;
    return { p, i, de, ate, feitos };
  });

  return (
    <div
      className="fixed inset-0 lg:left-[var(--sidebar-w,18rem)] z-[110] bg-white lg:bg-slate-50 overflow-y-auto animate-slide-up"
      data-lenis-prevent
    >
      <div className="sticky top-0 bg-white/90 backdrop-blur-md px-6 py-4 flex items-center gap-3 border-b border-slate-200/50 lg:z-10 lg:px-10 lg:py-5">
        <div className="flex items-center gap-3 w-full lg:max-w-4xl lg:mx-auto">
          <button
            onClick={onClose}
            className="p-2 -ml-2 rounded-full hover:bg-slate-100 text-slate-500 lg:cursor-pointer"
          >
            <ArrowLeft size={22} />
          </button>
          <h2 className="text-xl lg:text-2xl font-bold text-slate-800">A jornada</h2>
        </div>
      </div>

      <div className="p-6 pb-32 space-y-3 lg:max-w-4xl lg:mx-auto lg:p-8 lg:pb-24 lg:space-y-4">
        {/* Dois caminhos porque são duas situações diferentes: quem casa no
            meio do plano continua de onde parou; quem terminou a volta
            recomeça do dia 1 com a outra leitura. Fica no topo porque, com 29
            fases na lista, no rodapé ninguém chegava até aqui. */}
        <div className="bg-white border border-slate-100 rounded-2xl p-4">
          <p className="text-xs font-bold text-slate-700">
            Leitura de {TRACKS[track].toLowerCase()}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
            O devocional de cada dia é escrito para a fase de vocês. As leituras
            não mudam.
          </p>
          <div className="mt-3 space-y-1">
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Recomeçar do dia 1 com a leitura de ${TRACKS[
                      outra
                    ].toLowerCase()}? O progresso desta volta fica guardado.`
                  )
                )
                  setTrack(outra, { restart: true });
              }}
              className="block w-full text-left text-xs font-bold text-rose-600 hover:text-rose-700 py-2 px-3 -mx-1 rounded-xl hover:bg-rose-50 lg:cursor-pointer"
            >
              Mudar para {TRACKS[outra].toLowerCase()} e recomeçar do dia 1
            </button>
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `Passar a ler a versão para ${TRACKS[
                      outra
                    ].toLowerCase()} a partir do dia atual? O progresso continua o mesmo.`
                  )
                )
                  setTrack(outra);
              }}
              className="block w-full text-left text-xs font-bold text-slate-500 hover:text-slate-700 py-2 px-3 -mx-1 rounded-xl hover:bg-slate-50 lg:cursor-pointer"
            >
              Mudar e continuar no dia atual
            </button>
          </div>
        </div>

        {linhas.map(({ p, i, de, ate, feitos }) => {
          const pct = Math.round((feitos / p.dayCount) * 100);
          const eAtual = i === atual;
          return (
            <div
              key={p.id}
              className={`rounded-2xl p-4 border transition-all ${
                eAtual
                  ? "bg-rose-50 border-rose-200 shadow-sm"
                  : "bg-white border-slate-100"
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 ${
                    pct === 100
                      ? "bg-emerald-100 text-emerald-600"
                      : eAtual
                      ? "bg-rose-500 text-white"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {pct === 100 ? <Check size={16} /> : i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-bold text-slate-800 text-sm leading-tight">
                    {p.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{p.subtitle}</p>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300 mt-1">
                    dias {de}–{ate}
                  </p>
                  <div className="h-1 bg-slate-100 rounded-full overflow-hidden mt-2">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        pct === 100 ? "bg-emerald-500" : "bg-rose-400"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        <p className="text-[11px] text-slate-400 text-center pt-6 leading-relaxed">
          Novas fases são acrescentadas conforme o plano avança, até cobrir a
          Bíblia inteira.
        </p>
      </div>
    </div>
  );
}

/** Fechado por padrão: a leitura vem primeiro, sem spoiler. */
function Collapsible({ icon, label, open, onToggle, children }) {
  return (
    <div className="mb-8">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 mb-3 group"
      >
        {icon}
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-widest group-hover:text-slate-600 transition-colors">
          {label}
        </h3>
        <span className="flex-1 h-px bg-slate-200/70" />
        {open ? (
          <ChevronUp size={16} className="text-slate-400" />
        ) : (
          <span className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300 group-hover:text-slate-500 transition-colors">
            abrir depois da leitura
            <ChevronDown size={16} className="text-slate-400" />
          </span>
        )}
      </button>
      {open && <div className="animate-enter-view">{children}</div>}
    </div>
  );
}
