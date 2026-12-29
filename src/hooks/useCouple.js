import { useState, useEffect } from "react";
import { db, auth } from "../config/firebase";
import { TRACKS, DEFAULT_TRACK } from "../data/couplesPlan";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  runTransaction,
  arrayUnion,
  arrayRemove,
  deleteField,
  serverTimestamp,
} from "firebase/firestore";

// Sem 0/O e 1/I/L: o código é ditado por WhatsApp ou em voz alta.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LEN = 8;

const newCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint32Array(CODE_LEN)),
    (n) => ALPHABET[n % ALPHABET.length]
  ).join("");

/**
 * Casal em couples/{codigo}, onde o ID do documento É o código de convite.
 * Isso dispensa query, índice e servidor: quem recebe o código lê o
 * documento direto pelo caminho.
 */
export function useCouple(user) {
  const [coupleId, setCoupleId] = useState(null);
  const [coupleDoc, setCoupleDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const disabled = !user || user.isAnonymous;
  // Evita estado obsoleto: quando coupleId vira null (ex.: após leaveCouple),
  // o objeto couple some imediatamente mesmo antes de qualquer efeito rodar.
  const couple =
    !disabled && coupleId && coupleDoc?.id === coupleId ? coupleDoc : null;

  // 1. Descobre a qual casal o usuário pertence
  useEffect(() => {
    if (disabled) return;

    const unsubscribe = onSnapshot(
      doc(db, "users", user.uid),
      (snap) => {
        setCoupleId(snap.data()?.coupleId || null);
        setLoading(false);
      },
      (err) => {
        console.error("Couple profile error:", err);
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, [disabled, user?.uid]);

  // 2. Acompanha o casal em si
  useEffect(() => {
    if (disabled || !coupleId) return;

    const unsubscribe = onSnapshot(
      doc(db, "couples", coupleId),
      (snap) =>
        setCoupleDoc(snap.exists() ? { id: snap.id, ...snap.data() } : null),
      (err) => console.error("Couple error:", err)
    );
    return () => unsubscribe();
  }, [disabled, coupleId]);

  // 3. Fixa a posição no dia corrente do casal na primeira abertura.
  useEffect(() => {
    if (disabled || !couple || !couple.members?.includes(user.uid)) return;
    if (couple.positions?.[user.uid] != null) return;
    updateDoc(doc(db, "couples", couple.id), {
      [`positions.${user.uid}`]: Math.max(1, Number(couple.currentDay) || 1),
    }).catch((err) => console.error("Couple position error:", err));
  }, [disabled, couple, user?.uid]);

  const profile = () => ({
    name: (user.displayName || user.email?.split("@")[0] || "Alguém").slice(
      0,
      100
    ),
  });

  const createCouple = async (track = DEFAULT_TRACK) => {
    setError(null);
    let code;
    for (let i = 0; i < 5; i++) {
      const candidate = newCode();
      try {
        const existing = await getDoc(doc(db, "couples", candidate));
        if (!existing.exists()) {
          code = candidate;
          break;
        }
      } catch {
        continue;
      }
    }
    if (!code) {
      setError("Não foi possível gerar um código. Tente de novo.");
      return null;
    }

    await setDoc(doc(db, "couples", code), {
      members: [user.uid],
      profiles: { [user.uid]: profile() },
      planId: "casais",
      track,
      currentDay: 1,
      positions: { [user.uid]: 1 },
      completions: { [user.uid]: [] },
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, "users", user.uid), { coupleId: code }, { merge: true });
    return code;
  };

  const joinCouple = async (rawCode) => {
    setError(null);
    const code = rawCode.trim().toUpperCase();

    let snap;
    try {
      snap = await getDoc(doc(db, "couples", code));
    } catch {
      setError("Código não encontrado. Confira as letras.");
      return false;
    }
    if (!snap.exists()) {
      setError("Código não encontrado. Confira as letras.");
      return false;
    }
    const data = snap.data();
    if (data.members.includes(user.uid)) {
      await setDoc(doc(db, "users", user.uid), { coupleId: code }, { merge: true });
      return true;
    }
    if (data.members.length >= 2) {
      setError("Esse código já está em uso por outro casal.");
      return false;
    }

    await updateDoc(doc(db, "couples", code), {
      members: arrayUnion(user.uid),
      [`profiles.${user.uid}`]: profile(),
      [`completions.${user.uid}`]: [],
    });
    await setDoc(doc(db, "users", user.uid), { coupleId: code }, { merge: true });
    return true;
  };

  const leaveCouple = async () => {
    if (!couple) return;
    const coupleRef = doc(db, "couples", couple.id);
    const diasComNota = Object.keys(couple.notes || {}).filter(
      (day) => couple.notes[day]?.[user.uid] != null
    );
    // Cada atualização remove um dia por vez para respeitar a regra de
    // affectedKeys().size() <= 1 em notes.
    for (const day of diasComNota) {
      await updateDoc(coupleRef, {
        [`notes.${day}.${user.uid}`]: deleteField(),
      });
    }
    await updateDoc(coupleRef, {
      members: arrayRemove(user.uid),
      [`profiles.${user.uid}`]: deleteField(),
      [`completions.${user.uid}`]: deleteField(),
      [`positions.${user.uid}`]: deleteField(),
    });
    await setDoc(
      doc(db, "users", user.uid),
      { coupleId: null },
      { merge: true }
    );
    setCoupleId(null);
    setCoupleDoc(null);
  };

  /**
   * Marca o dia como concluído por mim usando transação atômica: evita a race
   * condition em que os dois marcam ao mesmo tempo e nenhum avança currentDay,
   * e garante que concluir um dia atrasado nunca regrida currentDay.
   */
  const completeDay = async (day, totalDays) => {
    if (!couple) return;
    const coupleRef = doc(db, "couples", couple.id);

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(coupleRef);
      if (!snap.exists()) return;
      const data = snap.data() || {};
      const members = Array.isArray(data.members) ? data.members : [];
      if (!members.includes(user.uid)) return;

      const completions = data.completions || {};
      const mine = Array.isArray(completions[user.uid])
        ? completions[user.uid]
        : [];
      const nextMine = mine.includes(day) ? mine : [...mine, day];

      const updates = { [`completions.${user.uid}`]: nextMine };

      const todosMarcaram = members.every((uid) =>
        uid === user.uid
          ? true
          : (completions[uid] || []).includes(day)
      );

      if (todosMarcaram) {
        const atual = Math.max(1, Number(data.currentDay) || 1);
        const proximo = Math.min(day + 1, totalDays);
        if (proximo > atual) {
          updates.currentDay = proximo;
        }
      }

      tx.update(coupleRef, updates);
    });

    // Dispara aviso ao parceiro em segundo plano (sem travar a interface)
    try {
      auth.currentUser
        ?.getIdToken()
        .then((idToken) => {
          if (!idToken) return;
          fetch("/api/avisar-par", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ coupleId: couple.id, dia: day }),
          }).catch((err) => {
            console.warn("[useCouple] Falha na rede ao avisar par:", err);
          });
        })
        .catch((err) => {
          console.warn(
            "[useCouple] Não foi possível obter token para avisar par:",
            err
          );
        });
    } catch (err) {
      console.warn("[useCouple] Erro ao disparar aviso ao par:", err);
    }
  };

  const uncompleteDay = async (day) => {
    if (!couple) return;
    await updateDoc(doc(db, "couples", couple.id), {
      [`completions.${user.uid}`]: arrayRemove(day),
      currentDay: Math.min(couple.currentDay || 1, day),
      [`positions.${user.uid}`]: day,
    });
  };

  const saveNote = async (day, text) => {
    if (!couple) return;
    await updateDoc(doc(db, "couples", couple.id), {
      [`notes.${day}.${user.uid}`]: text.slice(0, 2000),
    });
  };

  const goToDay = async (day) => {
    if (!couple) return;
    await updateDoc(doc(db, "couples", couple.id), {
      [`positions.${user.uid}`]: day,
    });
  };

  const setTrack = async (track, { restart = false } = {}) => {
    if (!couple) return;
    if (!TRACKS[track]) return;
    if (!restart) {
      await updateDoc(doc(db, "couples", couple.id), { track });
      return;
    }
    await updateDoc(doc(db, "couples", couple.id), {
      track,
      currentDay: 1,
      completions: Object.fromEntries(couple.members.map((uid) => [uid, []])),
      positions: Object.fromEntries(couple.members.map((uid) => [uid, 1])),
      laps: arrayUnion({
        track: couple.track || DEFAULT_TRACK,
        completions: couple.completions || {},
        at: new Date().toISOString(),
      }),
    });
  };

  const partnerUid = couple?.members.find((uid) => uid !== user?.uid) || null;

  const myDay = couple
    ? Math.max(1, Number(couple.positions?.[user?.uid] ?? couple.currentDay) || 1)
    : 1;

  return {
    couple,
    myDay,
    track: TRACKS[couple?.track] ? couple.track : DEFAULT_TRACK,
    partnerUid,
    partnerName: partnerUid ? couple?.profiles?.[partnerUid]?.name : null,
    isPaired: (couple?.members.length || 0) >= 2,
    loading: disabled ? false : loading,
    error,
    createCouple,
    joinCouple,
    leaveCouple,
    completeDay,
    uncompleteDay,
    saveNote,
    goToDay,
    setTrack,
  };
}
