import { useState, useCallback } from "react";
import { BOOK_NAMES } from "../data/bibleBookNames.js";

// bible.json tem ~3,8 MB. Import dinâmico com a promise memoizada para ele
// virar um chunk separado em vez de entrar no bundle principal. Se falhar
// (queda momentânea de rede), limpa o cache para permitir nova tentativa.
let biblePromise;
const loadBible = () => {
  if (!biblePromise) {
    biblePromise = import("../data/bible.json")
      .then((m) => m.default)
      .catch((err) => {
        biblePromise = null;
        throw err;
      });
  }
  return biblePromise;
};

const stripAccents = (str) =>
  String(str ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

// Create a reverse mapping for name -> abbreviation lookup (with and without accents)
const NAME_TO_ABBREV = Object.entries(BOOK_NAMES).reduce(
  (acc, [abbrev, name]) => {
    acc[name.toLowerCase()] = abbrev;
    acc[stripAccents(name)] = abbrev;
    return acc;
  },
  {}
);

export const resolveBookAbbrev = (bookName) => {
  if (!bookName) return null;
  const lower = bookName.trim().toLowerCase();
  return NAME_TO_ABBREV[lower] || NAME_TO_ABBREV[stripAccents(lower)] || null;
};

export const canonicalBookName = (bookName) => {
  const abbrev = resolveBookAbbrev(bookName);
  return abbrev ? BOOK_NAMES[abbrev] : null;
};

/**
 * Number of verses in a chapter. Async so it survives bible.json becoming
 * a dynamic import.
 */
export const getVerseCount = async (bookName, chapter) => {
  const abbrev = resolveBookAbbrev(bookName);
  if (!abbrev) return 0;
  const bible = await loadBible();
  const bookData = bible.find((b) => b.abbrev === abbrev);
  return bookData?.chapters[chapter - 1]?.length || 0;
};

/**
 * Versículos de um trecho, para mostrar o texto dentro de um plano.
 * capFim/ate podem passar do capítulo (Gênesis 1.1–2.3); de/ate nulos = capítulo inteiro.
 * Devolve [{ cap, v, texto }].
 */
export const getPassage = async ({ livro, cap, de, capFim, ate }) => {
  const abbrev = resolveBookAbbrev(livro);
  if (!abbrev) return [];
  const bible = await loadBible();
  const book = bible.find((b) => b.abbrev === abbrev);
  const out = [];
  for (let c = cap; c <= (capFim ?? cap); c++) {
    const versos = book?.chapters[c - 1] || [];
    const ini = c === cap && de ? de : 1;
    const fim = c === capFim && ate ? ate : versos.length;
    for (let v = ini; v <= fim && v <= versos.length; v++) out.push({ cap: c, v, texto: versos[v - 1] });
  }
  return out;
};

export const useBibleApi = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  /**
   * Searches for a term in the entire Bible (Local JSON).
   * @param {string} term - The term to search for (e.g., "Jesus").
   * @param {{ allowRegex?: boolean }} options - Só o conteúdo curado do app
   *   (knowledgeBase.search_term) pode usar o prefixo "regex:".
   * @returns {Promise<Array>} - Array of found verses.
   */
  const searchVerses = useCallback(async (term, { allowRegex = false } = {}) => {
    if (!term) return [];
    setLoading(true);
    setError(null);

    try {
      const BIBLE_DATA = await loadBible();

      const results = [];
      // Helper to escape regex special characters
      const escapeRegExp = (string) => {
        return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      };

      let pattern;
      let regex;

      // Check for advanced regex mode
      if (allowRegex && term.startsWith("regex:")) {
        const rawPattern = term.slice("regex:".length).trim();
        if (rawPattern.length > 200) {
          throw new Error("Padrão de busca longo demais.");
        }
        regex = new RegExp(rawPattern, "iu");
      } else {
        // Original logic
        const createFlexibleRegex = (input) => {
          const charMap = {
            a: "[aáàâãäå]",
            e: "[eéèêë]",
            i: "[iíìîï]",
            o: "[oóòôõö]",
            u: "[uúùûü]",
            c: "[cç]",
            n: "[nñ]",
          };

          return stripAccents(input)
            .split("")
            .map((char) => {
              if (charMap[char]) return charMap[char];
              return escapeRegExp(char);
            })
            .join("");
        };

        pattern = createFlexibleRegex(term);
        regex = new RegExp(`(?<!\\p{L})${pattern}(?!\\p{L})`, "iu");
      }

      // Iterate through the local Bible data
      BIBLE_DATA.forEach((book) => {
        const bookName = BOOK_NAMES[book.abbrev] || book.abbrev;

        book.chapters.forEach((chapter, chapterIndex) => {
          chapter.forEach((verseText, verseIndex) => {
            // Use regex.test() for smart matching
            if (regex.test(verseText)) {
              results.push({
                book: {
                  name: bookName,
                  id: book.abbrev,
                },
                chapter: chapterIndex + 1,
                number: verseIndex + 1,
                text: verseText,
              });
            }
          });
        });
      });

      return results;
    } catch (err) {
      console.error("Erro na busca local:", err);
      setError("Falha ao buscar versículos na base local.");
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Gets the text of a specific verse (e.g., "Mateus 1:16") from Local JSON.
   * @param {string} reference - The reference string.
   * @returns {Promise<string>} - The verse text.
   */
  const getVerseText = useCallback(async (reference) => {
    if (!reference) return null;
    setLoading(true);
    setError(null);

    try {
      // Parse reference: "Mateus 1:16" -> Book: "Mateus", Chapter: 1, Verse: 16
      // This regex handles standard formats like "1 João 1:9" or "Gênesis 1:1"
      // Also handles simple cases without accents if passed that way, but regex assumes Space Separator
      const match = reference.match(/^(.+?)\s+(\d+):(\d+)$/);

      if (!match) {
        // Try to handle cases without spaces if any? No, stick to standard.
        console.warn(
          `Formato de referência inválido ou não suportado: ${reference}`
        );
        return "Referência inválida.";
      }

      const [, bookName, chapterStr, verseStr] = match;
      const chapter = parseInt(chapterStr);
      const verse = parseInt(verseStr);

      // Find abbrev (case and accent insensitive lookup)
      const abbrev = resolveBookAbbrev(bookName);

      if (!abbrev) {
        throw new Error(`Livro não encontrado na base: ${bookName}`);
      }

      const BIBLE_DATA = await loadBible();
      const bookData = BIBLE_DATA.find((b) => b.abbrev === abbrev);

      if (!bookData) {
        throw new Error(`Dados do livro não encontrados para: ${abbrev}`);
      }

      const chapterData = bookData.chapters[chapter - 1];
      if (!chapterData) {
        throw new Error(`Capítulo ${chapter} não encontrado em ${bookName}`);
      }

      const text = chapterData[verse - 1];
      if (!text) {
        throw new Error(
          `Versículo ${verse} não encontrado em ${bookName} ${chapter}`
        );
      }

      return text;
    } catch (err) {
      console.error("Erro ao obter texto do versículo:", err);
      return "Texto não encontrado offline.";
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Gets all verses of a specific chapter.
   * @param {string} bookName - Name of the book (e.g., "Gênesis").
   * @param {number} chapter - Chapter number.
   * @returns {Promise<Array>} - Array of verse objects.
   */
  const getChapter = useCallback(async (bookName, chapter) => {
    if (!bookName || !chapter) return [];
    setLoading(true);
    setError(null);

    try {
      // Find abbrev (case and accent insensitive lookup)
      const abbrev = resolveBookAbbrev(bookName);
      if (!abbrev) throw new Error(`Livro não encontrado: ${bookName}`);

      const BIBLE_DATA = await loadBible();
      const bookData = BIBLE_DATA.find((b) => b.abbrev === abbrev);
      if (!bookData) throw new Error(`Dados não encontrados para: ${abbrev}`);

      const chapterData = bookData.chapters[chapter - 1];
      if (!chapterData) throw new Error(`Capítulo ${chapter} não encontrado.`);

      // Map to standard format
      const verses = chapterData.map((text, index) => ({
        book: { name: BOOK_NAMES[abbrev] || bookName, id: abbrev },
        chapter: chapter,
        number: index + 1,
        text: text,
      }));

      return verses;
    } catch (err) {
      console.error("Erro ao buscar capítulo:", err);
      setError("Erro ao carregar capítulo.");
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  return { searchVerses, getVerseText, getChapter, loading, error };
};
