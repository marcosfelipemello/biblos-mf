import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Book,
  Highlighter,
  Grid3X3,
  ListOrdered,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { useBibleApi, getVerseCount } from "../hooks/useBibleApi";
import { useAuth } from "../hooks/useAuth";
import { useHighlights } from "../hooks/useHighlights";
import SmartText from "./SmartText";
import { BOOK_NAMES } from "../data/bibleBookNames";
import { BIBLE_CHAPTER_COUNTS } from "../data/bibleStructure";

// Define OT and NT books for the selector
const OT_BOOKS = [
  "Gênesis",
  "Êxodo",
  "Levítico",
  "Números",
  "Deuteronômio",
  "Josué",
  "Juízes",
  "Rute",
  "1 Samuel",
  "2 Samuel",
  "1 Reis",
  "2 Reis",
  "1 Crônicas",
  "2 Crônicas",
  "Esdras",
  "Neemias",
  "Ester",
  "Jó",
  "Salmos",
  "Provérbios",
  "Eclesiastes",
  "Cânticos",
  "Isaías",
  "Jeremias",
  "Lamentações",
  "Ezequiel",
  "Daniel",
  "Oséias",
  "Joel",
  "Amós",
  "Obadias",
  "Jonas",
  "Miquéias",
  "Naum",
  "Habacuque",
  "Sofonias",
  "Ageu",
  "Zacarias",
  "Malaquias",
];

const NT_BOOKS = [
  "Mateus",
  "Marcos",
  "Lucas",
  "João",
  "Atos",
  "Romanos",
  "1 Coríntios",
  "2 Coríntios",
  "Gálatas",
  "Efésios",
  "Filipenses",
  "Colossenses",
  "1 Tessalonicenses",
  "2 Tessalonicenses",
  "1 Timóteo",
  "2 Timóteo",
  "Tito",
  "Filemom",
  "Hebreus",
  "Tiago",
  "1 Pedro",
  "2 Pedro",
  "1 João",
  "2 João",
  "3 João",
  "Judas",
  "Apocalipse",
];

export default function BibleReader({
  entities,
  onEntityClick,
  currentBook,
  setCurrentBook,
  currentChapter,
  setCurrentChapter,
  scrollContainerRef,
  targetVerse,
  setTargetVerse,
  onScrollComplete,
  lenis,
  isHeaderVisible = true,
  isActive = true,
  returnContext = null,
  onReturn = null,
}) {
  const { user } = useAuth();
  const { getChapter, loading, error: chapterError } = useBibleApi();
  const [verses, setVerses] = useState([]);
  const [retryCount, setRetryCount] = useState(0);
  const [showBookSelector, setShowBookSelector] = useState(false);

  // Desktop testament state
  const [desktopTestament, setDesktopTestament] = useState(() =>
    NT_BOOKS.includes(currentBook) ? "NT" : "OT"
  );

  useEffect(() => {
    if (NT_BOOKS.includes(currentBook)) setDesktopTestament("NT");
    else setDesktopTestament("OT");
  }, [currentBook]);

  // Chapter/Verse Selector State
  // Leitura em tela cheia (só computador): esconde as barras laterais e pede tela cheia ao navegador.
  // Só permanece ativa enquanto a aba Bíblia está visível (BibleReader fica montado em background).
  const [telaCheia, setTelaCheia] = useState(false);
  const telaCheiaAtiva = telaCheia && isActive;

  useEffect(() => {
    document.documentElement.classList.toggle("leitura-cheia", telaCheiaAtiva);
    if (!telaCheiaAtiva) {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      return;
    }
    const sair = () => {
      if (!document.fullscreenElement) setTelaCheia(false);
    };
    document.addEventListener("fullscreenchange", sair);
    return () => {
      document.removeEventListener("fullscreenchange", sair);
      document.documentElement.classList.remove("leitura-cheia");
    };
  }, [telaCheiaAtiva]);

  useEffect(
    () => () => {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
    },
    []
  );

  const alternarTelaCheia = () => {
    if (telaCheiaAtiva) {
      if (document.fullscreenElement) {
        document.exitFullscreen?.().catch(() => {});
      }
      setTelaCheia(false);
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setTelaCheia(true);
    }
  };

  const [showChapterSelector, setShowChapterSelector] = useState(false);
  const [selectionStep, setSelectionStep] = useState("chapter"); // 'chapter' | 'verse'
  const [tempSelectedChapter, setTempSelectedChapter] = useState(null);
  const [verseCount, setVerseCount] = useState(0);

  // Highlighting Hook
  const { isHighlighted, toggleHighlight } = useHighlights(
    user,
    currentBook,
    currentChapter
  );

  // Use props instead of local state
  const book = currentBook;
  const chapter = currentChapter;

  useEffect(() => {
    let active = true;
    const loadChapter = async () => {
      setVerses([]); // Clear verses to avoid stale content
      const data = await getChapter(book, chapter);
      if (active) setVerses(data);
    };
    loadChapter();
    return () => {
      active = false;
    };
  }, [book, chapter, getChapter, retryCount]);

  // Track previous location
  const lastLocation = React.useRef({ book: null, chapter: null });
  const colunaRef = React.useRef(null);

  React.useLayoutEffect(() => {
    if (loading || verses.length === 0) return;

    let intervalId = null;
    let timeoutId = null;

    if (scrollContainerRef && scrollContainerRef.current) {
      // BRANCH 1: TARGET VERSE (High Priority)
      if (targetVerse) {
        let attempts = 0;
        const maxAttempts = 40;

        const tryScroll = () => {
          const verseEl = document.getElementById(`verse-${targetVerse}`);
          if (verseEl) {
            verseEl.scrollIntoView({ behavior: "smooth", block: "center" });

            // Visual indication for navigation (separate from highlight)
            verseEl.animate(
              [
                { backgroundColor: "rgba(251, 191, 36, 0.3)" },
                { backgroundColor: "transparent" },
              ],
              { duration: 2000 }
            );

            timeoutId = setTimeout(() => {
              if (onScrollComplete) onScrollComplete();
            }, 500);
            return true;
          }
          return false;
        };

        if (!tryScroll()) {
          intervalId = setInterval(() => {
            attempts++;
            if (tryScroll() || attempts >= maxAttempts) {
              clearInterval(intervalId);
              intervalId = null;
              if (attempts >= maxAttempts) {
                if (onScrollComplete) onScrollComplete();
              }
            }
          }, 50);
        }

        lastLocation.current = { book, chapter };
      } else {
        // BRANCH 2: CHAPTER CHANGE
        const isNewBookOrChapter =
          lastLocation.current.book !== book ||
          lastLocation.current.chapter !== chapter;

        if (isNewBookOrChapter) {
          if (lenis) {
            lenis.scrollTo(0, { immediate: true });
          } else {
            scrollContainerRef.current.scrollTop = 0;
          }
          if (colunaRef.current) colunaRef.current.scrollTop = 0; // computador: a leitura rola aqui
          lastLocation.current = { book, chapter };
        }
      }
    }

    return () => {
      if (intervalId) clearInterval(intervalId);
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [
    loading,
    verses,
    targetVerse,
    onScrollComplete,
    book,
    chapter,
    lenis,
    scrollContainerRef,
  ]);

  const lastChapter = BIBLE_CHAPTER_COUNTS[book] || Infinity;
  const isLastChapter = chapter >= lastChapter;

  // Load the real verse count when the selector reaches the verse step
  useEffect(() => {
    if (selectionStep !== "verse" || !tempSelectedChapter) return;
    let active = true;
    getVerseCount(book, tempSelectedChapter).then((n) => {
      if (active) setVerseCount(n);
    });
    return () => {
      active = false;
    };
  }, [selectionStep, tempSelectedChapter, book]);

  const handleNext = () => {
    if (isLastChapter) return;
    setCurrentChapter((prev) => prev + 1);
  };

  const handlePrev = () => {
    if (chapter > 1) setCurrentChapter((prev) => prev - 1);
  };

  // Click Handler for Verse
  const handleVerseClick = (e, verseNum) => {
    // If clicking a specialized entity button, ignore
    if (e.target.closest("button") || e.target.closest("a")) return;

    toggleHighlight(verseNum, "amber");
  };

  return (
    <div className="pb-20 lg:pb-8 animate-enter-view lg:flex lg:flex-row lg:h-full lg:overflow-hidden">
      {/* DESKTOP SIDE PANEL (LIVROS E CAPÍTULOS) - Only visible on lg: (>= 1024px) */}
      <aside data-painel-livros className="hidden lg:flex lg:flex-col lg:w-72 lg:shrink-0 lg:border-r lg:border-slate-100 lg:bg-slate-50/50 lg:h-full lg:overflow-hidden select-none">
        {/* Testament Switcher Tabs */}
        <div className="p-3 border-b border-slate-200/60 flex gap-1.5 bg-white/80 shrink-0">
          <button
            onClick={() => setDesktopTestament("OT")}
            className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              desktopTestament === "OT"
                ? "bg-amber-500 text-white shadow-sm"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            Antigo (39)
          </button>
          <button
            onClick={() => setDesktopTestament("NT")}
            className={`flex-1 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              desktopTestament === "NT"
                ? "bg-amber-500 text-white shadow-sm"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            Novo (27)
          </button>
        </div>

        {/* Scrollable Books List */}
        <div data-rolagem-pc className="flex-1 overflow-y-auto p-2 space-y-0.5 no-scrollbar">
          {(desktopTestament === "OT" ? OT_BOOKS : NT_BOOKS).map((b) => (
            <button
              key={b}
              onClick={() => {
                setCurrentBook(b);
                setCurrentChapter(1);
              }}
              className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                book === b
                  ? "bg-amber-500 text-white font-bold shadow-sm"
                  : "text-slate-600 hover:bg-slate-200/60"
              }`}
            >
              <span className="truncate">{b}</span>
              <span
                className={`text-[10px] ml-1 shrink-0 ${
                  book === b ? "text-white/80" : "text-slate-400"
                }`}
              >
                {BIBLE_CHAPTER_COUNTS[b]} cap
              </span>
            </button>
          ))}
        </div>

        {/* Chapters Grid for Active Book */}
        <div data-rolagem-pc className="p-3 border-t border-slate-200/60 bg-white/80 max-h-48 overflow-y-auto no-scrollbar shrink-0">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
              Capítulos • {book}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {Array.from(
              { length: BIBLE_CHAPTER_COUNTS[book] || 50 },
              (_, i) => i + 1
            ).map((num) => (
              <button
                key={num}
                onClick={() => setCurrentChapter(num)}
                className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  chapter === num
                    ? "bg-amber-500 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-amber-100/70 hover:text-amber-800"
                }`}
              >
                {num}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* READING COLUMN CONTAINER */}
      <div ref={colunaRef} data-rolagem-pc className="flex-1 lg:overflow-y-auto lg:h-full lg:px-12 lg:py-8 lg:flex lg:flex-col lg:items-center no-scrollbar w-full">
        {/* Botão de tela cheia (só computador) */}
        <button
          onClick={alternarTelaCheia}
          title={telaCheiaAtiva ? "Sair da tela cheia (Esc)" : "Ler em tela cheia"}
          className="hidden lg:flex fixed top-5 right-6 z-50 items-center gap-2 px-4 py-2.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-sm font-bold shadow-lg shadow-amber-500/30 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-300"
        >
          {telaCheiaAtiva ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          <span>{telaCheiaAtiva ? "Sair da tela cheia" : "Tela cheia"}</span>
        </button>

        {/* BARRA DE RETORNO AO PLANO/ORIGEM (Desktop: sempre visível acima do cabeçalho, inclusive em tela cheia) */}
        {returnContext && onReturn && (
          <div
            data-leitura-coluna
            className="hidden lg:flex lg:items-center lg:justify-between lg:w-full lg:max-w-[70ch] lg:mb-5 shrink-0"
          >
            <button
              type="button"
              onClick={onReturn}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-900 text-xs font-bold transition-all active:scale-95 cursor-pointer shadow-sm"
            >
              <ArrowLeft size={15} className="text-amber-600" />
              <span>Voltar para {returnContext.label}</span>
            </button>
          </div>
        )}

        {/* DESKTOP READING HEADER - Only visible on lg: (>= 1024px) */}
        <div data-leitura-coluna data-leitura-cabecalho className="hidden lg:flex lg:items-center lg:justify-between lg:w-full lg:max-w-[70ch] lg:pb-6 lg:mb-8 lg:border-b lg:border-slate-100 shrink-0">
          <button
            onClick={handlePrev}
            disabled={chapter === 1}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-slate-100 text-xs font-bold text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <ChevronLeft size={16} />
            <span>Capítulo Anterior</span>
          </button>

          <div className="text-center">
            <h2 className="font-serif font-bold text-2xl text-slate-900 leading-tight">
              {book} {chapter}
            </h2>
            <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest">
              {desktopTestament === "OT" ? "Antigo Testamento" : "Novo Testamento"}
            </span>
          </div>

          <button
            onClick={handleNext}
            disabled={isLastChapter}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full hover:bg-slate-100 text-xs font-bold text-slate-600 disabled:opacity-30 disabled:cursor-not-allowed transition-all cursor-pointer"
          >
            <span>Próximo Capítulo</span>
            <ChevronRight size={16} />
          </button>
        </div>

        {/* READER HEADER - FULL (visible when scrolled up, mobile/tablet only) */}
        <div
          className={`sticky top-0 z-30 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] flex lg:hidden items-center justify-between bg-white/95 backdrop-blur border-b border-slate-100 py-2 px-3 shadow-sm mb-2 h-14 ${
            isHeaderVisible
              ? "translate-y-0 opacity-100"
              : "-translate-y-full opacity-0 pointer-events-none"
          }`}
        >
          {/* PREV BUTTON */}
          <button
            onClick={handlePrev}
            disabled={chapter === 1}
            className="rounded-full hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-500 p-1.5 w-8"
          >
            <ChevronLeft size={20} className="text-slate-600" />
          </button>

          {/* CENTER INFO */}
          <div className="flex items-center flex-col flex-1">
            <button
              onClick={() => setShowBookSelector(true)}
              className="flex items-center rounded-full transition-all group gap-1.5 px-3 py-1 hover:bg-slate-50 border border-transparent hover:border-slate-200"
            >
              <span className="font-serif font-bold text-slate-800 group-hover:text-amber-700 leading-none text-lg">
                {book}
              </span>
              <Book
                size={14}
                className="text-slate-400 group-hover:text-amber-500"
              />
            </button>

            <button
              onClick={() => {
                setSelectionStep("chapter");
                setShowChapterSelector(true);
              }}
              className="font-bold text-amber-600 uppercase tracking-widest leading-none rounded text-[10px] mt-0.5 hover:bg-amber-50 px-2 py-0.5"
            >
              CAPÍTULO {chapter}
            </button>
          </div>

          {/* NEXT BUTTON */}
          <button
            onClick={handleNext}
            disabled={isLastChapter}
            className="rounded-full hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-500 p-1.5 w-8"
          >
            <ChevronRight size={20} className="text-slate-600" />
          </button>
        </div>

        {/* MINI HEADER - Book name only (visible when scrolled down, mobile/tablet only) */}
        <div
          className={`sticky top-0 z-30 transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] flex lg:hidden items-center justify-center bg-white/95 backdrop-blur-sm border-b border-slate-100/50 h-9 px-3 ${
            !isHeaderVisible
              ? "translate-y-0 opacity-100"
              : "-translate-y-full opacity-0 pointer-events-none"
          }`}
        >
          {returnContext && onReturn && (
            <button
              type="button"
              onClick={onReturn}
              className="absolute left-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 text-amber-800 text-[11px] font-bold active:scale-95 transition-all"
            >
              <ArrowLeft size={12} />
              <span>{returnContext.isPlan ? "Plano" : "Voltar"}</span>
            </button>
          )}
          <button
            onClick={() => setShowBookSelector(true)}
            className="px-3 py-0.5 rounded-full hover:bg-slate-50 transition-all"
          >
            <span className="font-serif font-bold text-slate-700 text-xs leading-none">
              {book} {chapter}
            </span>
          </button>
        </div>

        {/* BARRA DE RETORNO AO PLANO/ORIGEM (Mobile) */}
        {returnContext && onReturn && (
          <div className="lg:hidden px-4 mb-3">
            <button
              type="button"
              onClick={onReturn}
              className="w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-amber-50/90 hover:bg-amber-100 border border-amber-200/80 text-amber-900 text-xs font-bold active:scale-[0.98] transition-all shadow-sm"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <ArrowLeft size={15} className="text-amber-600 shrink-0" />
                <span className="truncate">Voltar para {returnContext.label}</span>
              </span>
              <span className="text-[10px] uppercase tracking-wider text-amber-600 shrink-0">
                {returnContext.isPlan ? "Concluir" : "Voltar"}
              </span>
            </button>
          </div>
        )}

      {/* CHAPTER/VERSE SELECTOR MODAL */}
      {showChapterSelector &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-white/95 backdrop-blur-xl overflow-hidden animate-enter-view flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between p-4 border-b border-slate-100 bg-white/80">
              <button
                onClick={() => {
                  if (selectionStep === "verse") setSelectionStep("chapter");
                  else setShowChapterSelector(false);
                }}
                className="p-2 -ml-2 rounded-full hover:bg-slate-100"
              >
                <ChevronLeft size={24} className="text-slate-600" />
              </button>
              <div className="flex flex-col items-center">
                <span className="font-bold text-slate-800">{book}</span>
                <span className="text-[10px] font-bold text-amber-600 uppercase tracking-widest">
                  {selectionStep === "chapter"
                    ? "Escolha o Capítulo"
                    : `Capítulo ${tempSelectedChapter} • Escolha o Versículo`}
                </span>
              </div>
              <button
                onClick={() => setShowChapterSelector(false)}
                className="px-3 py-1 bg-slate-100 rounded-full text-xs font-bold text-slate-500"
              >
                Cancelar
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6">
              {selectionStep === "chapter" ? (
                <div className="grid grid-cols-5 gap-3">
                  {Array.from(
                    { length: BIBLE_CHAPTER_COUNTS[book] || 50 },
                    (_, i) => i + 1
                  ).map((num) => (
                    <button
                      key={num}
                      onClick={() => {
                        setTempSelectedChapter(num);
                        setSelectionStep("verse");
                      }}
                      className={`aspect-square rounded-2xl flex items-center justify-center font-bold text-lg transition-all ${
                        chapter === num
                          ? "bg-amber-500 text-white shadow-lg shadow-amber-500/20"
                          : "bg-slate-50 text-slate-600 hover:bg-amber-50 hover:text-amber-600"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-5 gap-3">
                  {Array.from({ length: verseCount }, (_, i) => i + 1).map(
                    (num) => (
                      <button
                        key={num}
                        onClick={() => {
                          setCurrentChapter(tempSelectedChapter);
                          setTargetVerse(num);
                          setShowChapterSelector(false);
                        }}
                        className="aspect-square rounded-xl flex items-center justify-center font-medium text-sm bg-slate-50 text-slate-600 hover:bg-amber-50 hover:text-amber-600 transition-colors"
                      >
                        {num}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* BOOK SELECTION MODAL */}
      {showBookSelector &&
        createPortal(
          <div className="fixed inset-0 z-[9999] bg-white/95 backdrop-blur-xl overflow-y-auto animate-enter-view">
            <div className="min-h-screen px-6 py-8 pb-20 max-w-2xl mx-auto">
              <div className="flex justify-between items-center mb-8 sticky top-0 bg-white/95 py-4 border-b border-slate-100 z-10">
                <h2 className="text-2xl font-bold text-slate-800 font-serif">
                  Livros
                </h2>
                <button
                  onClick={() => setShowBookSelector(false)}
                  className="p-2 bg-slate-100 rounded-full hover:bg-slate-200 text-slate-500"
                >
                  <ChevronLeft size={24} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div>
                  <h3 className="text-amber-600 font-bold uppercase tracking-widest text-xs mb-6 border-b border-amber-100 pb-2">
                    Antigo Testamento
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {OT_BOOKS.map((b) => (
                      <button
                        key={b}
                        onClick={() => {
                          setCurrentBook(b);
                          setCurrentChapter(1);
                          setShowBookSelector(false);
                        }}
                        className={`p-3 rounded-xl text-sm font-medium text-left transition-all ${
                          book === b
                            ? "bg-amber-500 text-white shadow-lg shadow-amber-500/20"
                            : "bg-slate-50 text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-blue-600 font-bold uppercase tracking-widest text-xs mb-6 border-b border-blue-100 pb-2">
                    Novo Testamento
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    {NT_BOOKS.map((b) => (
                      <button
                        key={b}
                        onClick={() => {
                          setCurrentBook(b);
                          setCurrentChapter(1);
                          setShowBookSelector(false);
                        }}
                        className={`p-3 rounded-xl text-sm font-medium text-left transition-all ${
                          book === b
                            ? "bg-blue-600 text-white shadow-lg shadow-blue-500/20"
                            : "bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-blue-700"
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* TEXT CONTENT */}
      <div data-leitura-coluna className="px-4 max-w-2xl lg:max-w-[70ch] mx-auto w-full">
        {chapterError && !loading && verses.length === 0 ? (
          <div className="mt-10 p-6 rounded-2xl bg-red-50 border border-red-100 text-center space-y-3">
            <p className="text-sm font-bold text-red-700">
              Não foi possível carregar {book} {chapter}.
            </p>
            <div className="flex justify-center gap-2">
              <button
                onClick={() => setRetryCount((n) => n + 1)}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer"
              >
                Tentar novamente
              </button>
              <button
                onClick={() => {
                  setCurrentBook("Gênesis");
                  setCurrentChapter(1);
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Ir para Gênesis 1
              </button>
            </div>
          </div>
        ) : loading || verses.length === 0 ? (
          <div className="space-y-4 animate-pulse mt-8">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-4 bg-slate-100 rounded w-full"></div>
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            {verses.map((v) => {
              const highlighted = isHighlighted(v.number);
              return (
                <div
                  key={v.number}
                  id={`verse-${v.number}`}
                  onClick={(e) => handleVerseClick(e, v.number)}
                  className={`relative pl-3 group transition-all duration-300 cursor-pointer rounded-lg -mx-2 px-2 py-0.5 ${
                    highlighted
                      ? "bg-amber-100 border-l-4 border-amber-400"
                      : "hover:bg-slate-50 border-l-4 border-transparent"
                  }`}
                >
                  <span className="absolute left-0 top-1.5 text-[9px] font-bold text-slate-300 select-none">
                    {v.number}
                  </span>
                  <p data-leitura-texto className="text-[17px] lg:text-[19px] leading-relaxed lg:leading-[2] text-slate-700 font-serif">
                    <SmartText
                      text={v.text}
                      entities={entities}
                      onEntityClick={onEntityClick}
                    />
                  </p>
                </div>
              );
            })}

            {(returnContext && onReturn) || !isLastChapter ? (
              <div className="pt-8 pb-4 flex flex-col sm:flex-row items-center justify-center gap-3">
                {returnContext && onReturn && (
                  <button
                    type="button"
                    onClick={onReturn}
                    className="w-full sm:w-auto px-6 py-3.5 bg-slate-900 hover:bg-slate-800 text-white rounded-full font-bold text-sm shadow-lg shadow-slate-900/15 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft size={16} />
                    <span>Voltar para {returnContext.label}</span>
                  </button>
                )}
                {!isLastChapter && (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="w-full sm:w-auto px-6 py-3.5 bg-slate-50 border border-slate-200 rounded-full text-slate-600 font-bold text-sm hover:bg-amber-50 hover:text-amber-600 hover:border-amber-200 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Próximo Capítulo</span>
                    <ChevronRight size={16} />
                  </button>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
