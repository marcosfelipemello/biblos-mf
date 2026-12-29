import React, { useMemo } from "react";

const escapeRegExp = (string) =>
  string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Compila a RegExp de todas as entidades UMA única vez por referência de array,
// em vez de recompilar a cada versículo do capítulo.
const matcherCache = new WeakMap();

function getEntityMatcher(entities) {
  if (!Array.isArray(entities) || entities.length === 0) return null;
  if (matcherCache.has(entities)) return matcherCache.get(entities);

  const sorted = entities
    .filter((e) => e && typeof e.name === "string" && e.name.length > 0)
    .sort((a, b) => b.name.length - a.name.length);

  if (sorted.length === 0) {
    matcherCache.set(entities, null);
    return null;
  }

  const byName = new Map();
  const names = [];
  for (const entity of sorted) {
    if (!byName.has(entity.name)) {
      byName.set(entity.name, entity);
      names.push(escapeRegExp(entity.name));
    }
  }

  const matcher = {
    regex: new RegExp(`(?<!\\p{L})(${names.join("|")})(?!\\p{L})`, "gu"),
    byName,
  };
  matcherCache.set(entities, matcher);
  return matcher;
}

export default function SmartText({ text, entities, onEntityClick }) {
  const tokens = useMemo(() => {
    if (!text) return [];
    const matcher = getEntityMatcher(entities);
    if (!matcher) return [text];

    return text.split(matcher.regex).map((part) => {
      const match = matcher.byName.get(part);
      return match ? { part, match } : part;
    });
  }, [text, entities]);

  return (
    <span className="leading-relaxed text-slate-800">
      {tokens.map((token, index) => {
        if (typeof token === "string") return token;
        return (
          <span
            key={index}
            onClick={(e) => {
              e.stopPropagation();
              onEntityClick(token.match);
            }}
            className="text-amber-700 font-semibold cursor-pointer border-b border-amber-300 hover:bg-amber-100 transition-colors"
          >
            {token.part}
          </span>
        );
      })}
    </span>
  );
}
