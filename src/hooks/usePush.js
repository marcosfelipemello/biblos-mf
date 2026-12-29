import { useState, useEffect, useCallback } from "react";
import {
  getMessaging,
  getToken,
  deleteToken,
  onMessage,
  isSupported,
} from "firebase/messaging";
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { app, db, VAPID_KEY } from "../config/firebase";

const DEFAULT_PREFS = {
  manna: true,
  plan: true,
  salvation: true,
  couple: true,
};

const tokenStorageKey = (uid) => `biblos_push_token:${uid}`;

function readStoredToken(uid) {
  if (typeof window === "undefined" || !uid) return null;
  try {
    return localStorage.getItem(tokenStorageKey(uid)) || null;
  } catch {
    return null;
  }
}

function writeStoredToken(uid, value) {
  if (typeof window === "undefined" || !uid) return;
  try {
    if (value) localStorage.setItem(tokenStorageKey(uid), value);
    else localStorage.removeItem(tokenStorageKey(uid));
    // Remove chave legada sem UID para evitar vazamento entre contas
    localStorage.removeItem("biblos_push_token");
  } catch {
    /* armazenamento indisponível */
  }
}

function checkIsIOS() {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent || "";
  const isDirectIOS = /iPhone|iPad|iPod/i.test(ua);
  const isIPadOS =
    navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return isDirectIOS || isIPadOS;
}

function checkIsInstalado() {
  if (typeof window === "undefined") return false;
  const isStandaloneNavigator = window.navigator?.standalone === true;
  const isStandaloneMedia =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  return Boolean(isStandaloneNavigator || isStandaloneMedia);
}

function getIOSVersion() {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return null;
  }
  const ua = navigator.userAgent || "";
  const match = ua.match(/(?:iPhone OS|CPU OS|iPad OS|OS) (\d+)[._](\d+)/i);
  if (match) {
    return {
      major: parseInt(match[1], 10),
      minor: parseInt(match[2], 10),
    };
  }
  const verMatch = ua.match(/Version\/(\d+)[._](\d+)/i);
  if (
    verMatch &&
    (ua.includes("Safari") || navigator.platform === "MacIntel")
  ) {
    return {
      major: parseInt(verMatch[1], 10),
      minor: parseInt(verMatch[2], 10),
    };
  }
  return null;
}

/**
 * Hook para gerenciamento de notificações Web Push no Biblos MF.
 *
 * Regras:
 * 1. Pedir permissão SÓ no gesto explícito do usuário (nunca no carregamento).
 * 2. Gravar em users/{uid}/pushTokens/{token} (um documento por aparelho).
 * 3. Preferências em users/{uid}.notif = { manna, plan, salvation, couple }.
 * 4. Token local vinculado ao UID e validado contra o Firestore para nunca
 *    vazar entre contas nem mentir se o token tiver sido limpo no servidor.
 */
export function usePush(user) {
  const uid = user && !user.isAnonymous ? user.uid : null;
  const isIOS = checkIsIOS();
  const [isInstalado, setIsInstalado] = useState(() => checkIsInstalado());

  const iosVer = isIOS ? getIOSVersion() : null;
  const isOldIOS = Boolean(
    isIOS &&
      iosVer &&
      (iosVer.major < 16 || (iosVer.major === 16 && iosVer.minor < 4))
  );

  const [supported, setSupported] = useState(null);
  const [permission, setPermission] = useState(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      return Notification.permission;
    }
    return "default";
  });

  const [tokenState, setTokenState] = useState(() => ({
    uid,
    value: readStoredToken(uid),
    verified: false,
  }));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [prefsState, setPrefsState] = useState({ uid: null, value: DEFAULT_PREFS });
  const [foregroundNotif, setForegroundNotif] = useState(null);

  const token = tokenState.uid === uid ? tokenState.value : readStoredToken(uid);
  const tokenVerified = tokenState.uid === uid ? tokenState.verified : false;
  const preferences =
    uid && prefsState.uid === uid ? prefsState.value : DEFAULT_PREFS;

  // Acompanha mudanças de modo de exibição (standalone)
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function"
    ) {
      const mediaQuery = window.matchMedia("(display-mode: standalone)");
      const handler = (e) =>
        setIsInstalado(
          Boolean(e.matches || window.navigator?.standalone === true)
        );
      if (typeof mediaQuery.addEventListener === "function") {
        mediaQuery.addEventListener("change", handler);
        return () => mediaQuery.removeEventListener("change", handler);
      } else if (typeof mediaQuery.addListener === "function") {
        mediaQuery.addListener(handler);
        return () => mediaQuery.removeListener(handler);
      }
    }
  }, []);

  // Estado de inscrição: exige UID ativo, permissão concedida e token confirmado no Firestore
  const isSubscribed = Boolean(
    uid && permission === "granted" && token && tokenVerified
  );

  // 1. Checa suporte do navegador/aparelho (sem pedir permissão)
  useEffect(() => {
    let mounted = true;

    async function checkSupport() {
      if (
        typeof window === "undefined" ||
        !("Notification" in window) ||
        !("serviceWorker" in navigator)
      ) {
        if (mounted) {
          setSupported(false);
          setPermission("unsupported");
        }
        return;
      }

      try {
        const sup = await isSupported();
        if (mounted) {
          setSupported(sup);
          setPermission(Notification.permission);
        }
      } catch (err) {
        console.warn("Push notifications not supported:", err);
        if (mounted) {
          setSupported(false);
          setPermission("unsupported");
        }
      }
    }

    checkSupport();
    return () => {
      mounted = false;
    };
  }, []);

  // 2. Acompanha preferências do usuário no Firestore (users/{uid}.notif)
  useEffect(() => {
    if (!uid) return;

    const userRef = doc(db, "users", uid);
    const unsub = onSnapshot(
      userRef,
      (snap) => {
        const data = snap.data();
        if (data?.notif) {
          setPrefsState({
            uid,
            value: {
              manna: data.notif.manna !== false,
              plan: data.notif.plan !== false,
              salvation: data.notif.salvation !== false,
              couple: data.notif.couple !== false,
            },
          });
        } else {
          setPrefsState({ uid, value: DEFAULT_PREFS });
        }
      },
      (err) => {
        console.error("Erro ao ler preferências de notificação:", err);
      }
    );

    return () => unsub();
  }, [uid]);

  // 2b. Verifica se o token local ainda existe na subcoleção deste usuário no Firestore
  useEffect(() => {
    if (!uid || !token) return;

    const tokenRef = doc(db, "users", uid, "pushTokens", token);
    const unsub = onSnapshot(
      tokenRef,
      (snap) => {
        if (snap.exists()) {
          setTokenState({ uid, value: token, verified: true });
        } else {
          writeStoredToken(uid, null);
          setTokenState({ uid, value: null, verified: false });
        }
      },
      (err) => {
        console.warn("Erro ao validar token de push:", err);
      }
    );

    return () => unsub();
  }, [uid, token]);

  // 2c. Recebe notificações FCM em primeiro plano (app aberto)
  useEffect(() => {
    if (!uid || !supported || !isSubscribed) return;

    let unsub = () => {};
    try {
      const messaging = getMessaging(app);
      unsub = onMessage(messaging, (payload) => {
        const dados = payload?.data || {};
        const title = dados.title || payload?.notification?.title || "Biblos";
        const body = dados.body || payload?.notification?.body || "";
        setForegroundNotif({ title, body, data: dados, at: Date.now() });
      });
    } catch (err) {
      console.warn("Erro ao escutar mensagens em foreground:", err);
    }

    return () => unsub();
  }, [uid, supported, isSubscribed]);

  const dismissForegroundNotif = useCallback(() => {
    setForegroundNotif(null);
  }, []);

  // 3. Solicitação de permissão e registro do token — EXCLUSIVAMENTE sob toque do usuário
  const subscribe = useCallback(async () => {
    if (!uid) {
      setError("Faça login com sua conta para ativar as notificações.");
      return null;
    }

    if (isIOS && !isInstalado) {
      setError(
        "No iPhone/iPad, adicione o Biblos à Tela de Início antes de ativar as notificações."
      );
      return null;
    }

    if (isOldIOS) {
      setError(
        "O Web Push no iPhone requer o iOS 16.4 ou superior. Atualize seu aparelho para receber notificações."
      );
      return null;
    }

    if (!supported) {
      setError("Este navegador ou aparelho não suporta notificações Web Push.");
      return null;
    }

    setLoading(true);
    setError(null);

    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);

      if (perm !== "granted") {
        setError("Permissão de notificação não foi concedida.");
        setLoading(false);
        return null;
      }

      if (!VAPID_KEY) {
        setError(
          "Chave VAPID pública ainda não foi configurada pelo administrador."
        );
        setLoading(false);
        return null;
      }

      const messaging = getMessaging(app);
      const fcmToken = await getToken(messaging, { vapidKey: VAPID_KEY });

      if (!fcmToken) {
        setError("Não foi possível obter o token de notificação.");
        setLoading(false);
        return null;
      }

      const tokenRef = doc(db, "users", uid, "pushTokens", fcmToken);
      await setDoc(tokenRef, {
        createdAt: serverTimestamp(),
        userAgent: navigator.userAgent || "desconhecido",
      });

      const userRef = doc(db, "users", uid);
      const userSnap = await getDoc(userRef);
      if (!userSnap.exists() || !userSnap.data()?.notif) {
        await setDoc(
          userRef,
          { notif: DEFAULT_PREFS },
          { merge: true }
        );
      }

      writeStoredToken(uid, fcmToken);
      setTokenState({ uid, value: fcmToken, verified: true });
      setLoading(false);
      return fcmToken;
    } catch (err) {
      console.error("Erro ao ativar notificações:", err);
      setError(err.message || "Falha ao registrar notificações.");
      setLoading(false);
      return null;
    }
  }, [uid, supported, isIOS, isInstalado, isOldIOS]);

  // 4. Descadastramento do aparelho
  const unsubscribe = useCallback(async () => {
    if (!uid) return false;

    setLoading(true);
    setError(null);

    const currentToken = token || readStoredToken(uid);

    try {
      try {
        const messaging = getMessaging(app);
        await deleteToken(messaging);
      } catch (err) {
        console.warn("Erro ao deletar token no FCM:", err);
      }

      if (currentToken) {
        try {
          const tokenRef = doc(db, "users", uid, "pushTokens", currentToken);
          await deleteDoc(tokenRef);
        } catch (err) {
          console.warn("Erro ao apagar token no Firestore:", err);
        }
      }

      writeStoredToken(uid, null);
      setTokenState({ uid, value: null, verified: false });
      setLoading(false);
      return true;
    } catch (err) {
      console.error("Erro ao desinscrever notificações:", err);
      setError(err?.message || "Falha ao desativar notificações.");
      setLoading(false);
      return false;
    }
  }, [uid, token]);

  // 5. Atualização de preferências
  const updatePreferences = useCallback(
    async (newPrefs) => {
      if (!uid) return;

      const merged = { ...preferences, ...newPrefs };
      setPrefsState({ uid, value: merged });

      try {
        const userRef = doc(db, "users", uid);
        await setDoc(userRef, { notif: newPrefs }, { merge: true });
      } catch (err) {
        console.error("Erro ao salvar preferências:", err);
      }
    },
    [uid, preferences]
  );

  return {
    supported,
    permission,
    isSubscribed,
    isIOS,
    isInstalado,
    isOldIOS,
    token,
    loading,
    error,
    preferences,
    foregroundNotif,
    dismissForegroundNotif,
    subscribe,
    unsubscribe,
    updatePreferences,
  };
}
