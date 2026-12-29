import React, { useState, useEffect, useMemo, useCallback } from "react";
import { auth } from "../config/firebase";
import {
  onAuthStateChanged,
  signInAnonymously,
  signOut,
  GoogleAuthProvider,
  signInWithPopup,
} from "firebase/auth";
import { AuthContext } from "./authContext";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(
      auth,
      async (authUser) => {
        if (!active) return;
        setUser(authUser);

        if (!authUser) {
          setIsAdmin(false);
          setLoading(false);
          return;
        }

        // Fonte única de verdade para admin: a custom claim do token.
        try {
          const token = await authUser.getIdTokenResult();
          if (active) setIsAdmin(!!token?.claims.admin);
        } catch (err) {
          console.error("Admin claim check failed:", err);
          if (active) setIsAdmin(false);
        }

        if (active) setLoading(false);
      },
      (err) => {
        console.error("Auth Error:", err);
        if (active) {
          setError(err);
          setLoading(false);
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (err) {
      console.error("Google Login Error:", err);
      setError(err);
      throw err;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
    } catch (err) {
      console.error("Logout Error:", err);
    }
  }, []);

  const loginAnonymously = useCallback(async () => {
    setError(null);
    try {
      await signInAnonymously(auth);
    } catch (err) {
      console.error("Anonymous Login Error:", err);
      setError(err);
      throw err;
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      isAdmin,
      loading,
      error,
      loginWithGoogle,
      loginAnonymously,
      logout,
      isAuthenticated: !!user,
    }),
    [user, isAdmin, loading, error, loginWithGoogle, loginAnonymously, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
