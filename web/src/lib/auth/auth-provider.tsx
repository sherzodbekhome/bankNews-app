"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Auth, User as FirebaseUser } from "firebase/auth";
import { apiFetch, ApiError, setAuthTokenGetter } from "@/lib/api";
import { FIREBASE_CONFIG, STORAGE } from "@/lib/config";
import { toAuthError } from "./firebase-errors";
import {
  AuthError,
  type AuthContextValue,
  type AuthErrorCode,
  type AuthStatus,
  type AuthUser,
  type TelegramWidgetUser,
} from "./types";

// Kirish tizimi (sayt va admin panel uchun umumiy):
//  - Telegram Login Widget → backend "tg." sessiya tokeni (localStorage, 30 kun)
//  - Firebase: Google va pochta+parol → ID token → backend /api/auth/verify
// Firebase SDK (~150 KB) faqat kerak bo'lganda yuklanadi: mehmon uchun sayt tez ochilsin.

type ServerUser = Partial<AuthUser> & { uid: string };

const AuthContext = createContext<AuthContextValue | null>(null);

const storage = {
  get(key: string) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // maxfiy rejim — sessiya faqat shu tabda yashaydi
    }
  },
  remove(key: string) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // e'tiborsiz
    }
  },
};

const TG_USER_KEY = `${STORAGE.tgToken}_user`;

// Google/pochta bilan kirilganda eski Telegram sessiyasi qolmasin: getToken() tg tokenni birinchi oladi —
// aks holda ekranda Google hisobi, serverga esa boshqa (Telegram) hisob nomidan so'rov ketadi
function dropTelegramSession() {
  storage.remove(STORAGE.tgToken);
  storage.remove(TG_USER_KEY);
}

function fromFirebase(user: FirebaseUser): AuthUser {
  return {
    uid: user.uid,
    name: user.displayName || user.email || "",
    email: user.email || undefined,
    photo_url: user.photoURL || undefined,
    provider: user.providerData[0]?.providerId || "password",
    email_verified: user.emailVerified,
    is_admin: false,
    synced: false,
  };
}

function mergeServer(base: AuthUser, server: ServerUser | undefined): AuthUser {
  if (!server) return base;
  return {
    ...base,
    ...server,
    // Server ismni bo'sh qaytarsa (token ichida "name" yo'q) — mavjud ism saqlanadi
    name: server.name || base.name,
    provider: base.provider,
    email_verified: base.email_verified,
    is_admin: !!server.is_admin,
    synced: true,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [error, setError] = useState<AuthErrorCode | null>(null);
  const authRef = useRef<Auth | null>(null);
  const firebaseLoading = useRef<Promise<Auth> | null>(null);

  const syncFirebaseUser = useCallback(async (fbUser: FirebaseUser | null) => {
    if (!fbUser) {
      storage.remove(STORAGE.firebaseSigned);
      if (!storage.get(STORAGE.tgToken)) {
        setUser(null);
        setStatus("guest");
      }
      return;
    }
    storage.set(STORAGE.firebaseSigned, "1");
    const base = fromFirebase(fbUser);
    setUser((prev) => (prev && prev.uid === base.uid ? { ...prev, ...base, is_admin: prev.is_admin, synced: prev.synced } : base));
    setStatus("authenticated");
    try {
      const data = await apiFetch<{ user: ServerUser }>("/api/auth/verify", {
        method: "POST",
        auth: false,
        body: { token: await fbUser.getIdToken() },
      });
      setUser(mergeServer(base, data.user));
      setError(null);
    } catch (caught) {
      const authError = toAuthError(caught);
      if (authError.code === "blocked") {
        setError("blocked");
        await authRef.current?.signOut().catch(() => {});
        return;
      }
      setError(authError.code); // foydalanuvchi kirgan, lekin server sinxroni keyinroq
    }
  }, []);

  const loadFirebase = useCallback((): Promise<Auth> => {
    if (authRef.current) return Promise.resolve(authRef.current);
    if (!firebaseLoading.current) {
      firebaseLoading.current = (async () => {
        const [{ initializeApp, getApps, getApp }, authModule] = await Promise.all([
          import("firebase/app"),
          import("firebase/auth"),
        ]);
        const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
        const auth = authModule.getAuth(app);
        authRef.current = auth;
        authModule.onAuthStateChanged(auth, (fbUser) => void syncFirebaseUser(fbUser));
        // signInWithRedirect dan qaytganda xato bo'lsa — yutib yubormaymiz
        authModule.getRedirectResult(auth).catch((caught) => setError(toAuthError(caught).code));
        return auth;
      })().catch((caught) => {
        firebaseLoading.current = null;
        throw new AuthError(toAuthError(caught).code === "generic" ? "network" : toAuthError(caught).code);
      });
    }
    return firebaseLoading.current;
  }, [syncFirebaseUser]);

  const getToken = useCallback(async (): Promise<string | null> => {
    const tgToken = storage.get(STORAGE.tgToken);
    if (tgToken) return tgToken;
    const current = authRef.current?.currentUser;
    return current ? current.getIdToken() : null;
  }, []);

  // Ilova ochilganda: avval Telegram sessiyasi, keyin Firebase (faqat avval kirgan bo'lsa)
  useEffect(() => {
    setAuthTokenGetter(getToken);
    let alive = true;
    (async () => {
      const tgToken = storage.get(STORAGE.tgToken);
      if (tgToken) {
        try {
          const data = await apiFetch<{ user: ServerUser }>("/api/user/me", { token: tgToken });
          if (!alive) return;
          const tgUser = { provider: "telegram", email_verified: false, ...data.user, name: data.user.name || "", is_admin: !!data.user.is_admin, synced: true } as AuthUser;
          storage.set(TG_USER_KEY, JSON.stringify(tgUser));
          setUser(tgUser);
          setStatus("authenticated");
          return;
        } catch (caught) {
          if (caught instanceof ApiError && (caught.status === 401 || caught.code === "blocked")) {
            storage.remove(STORAGE.tgToken);
            storage.remove(TG_USER_KEY);
            if (caught.code === "blocked") setError("blocked");
          } else {
            // Server uxlab yotibdi/internet yo'q — saqlangan profil bilan davom etamiz
            const cached = storage.get(TG_USER_KEY);
            if (cached && alive) {
              setUser({ ...(JSON.parse(cached) as AuthUser), synced: false });
              setStatus("authenticated");
              setError("server");
              return;
            }
          }
        }
      }
      if (storage.get(STORAGE.firebaseSigned) === "1") {
        loadFirebase().catch(() => alive && setStatus("guest"));
      } else if (alive) {
        setStatus("guest");
      }
    })();
    return () => {
      alive = false;
      setAuthTokenGetter(null);
    };
  }, [getToken, loadFirebase]);

  const signInGoogle = useCallback(async () => {
    const auth = await loadFirebase();
    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await import("firebase/auth");
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(auth, provider);
      dropTelegramSession();
    } catch (caught) {
      const authError = toAuthError(caught);
      // Popup bloklansa — sahifa orqali (redirect) kirish
      if (authError.code === "popupBlocked") {
        dropTelegramSession();
        return signInWithRedirect(auth, provider);
      }
      throw authError;
    }
  }, [loadFirebase]);

  const signInEmail = useCallback(
    async (email: string, password: string) => {
      const auth = await loadFirebase();
      const { signInWithEmailAndPassword } = await import("firebase/auth");
      try {
        await signInWithEmailAndPassword(auth, email, password);
        dropTelegramSession();
      } catch (caught) {
        throw toAuthError(caught);
      }
    },
    [loadFirebase],
  );

  const registerEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const auth = await loadFirebase();
      const { createUserWithEmailAndPassword, updateProfile, sendEmailVerification } = await import("firebase/auth");
      try {
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        dropTelegramSession();
        await updateProfile(credential.user, { displayName: name });
        // Xat yuborilmasa ham ro'yxatdan o'tish bekor bo'lmaydi — kabinetda "qayta yuborish" bor
        await sendEmailVerification(credential.user).catch(() => {});
        // Ism ID tokenga tushishi va server profili yangilanishi uchun
        await credential.user.getIdToken(true);
        await syncFirebaseUser(credential.user);
      } catch (caught) {
        throw toAuthError(caught);
      }
    },
    [loadFirebase, syncFirebaseUser],
  );

  const resetPassword = useCallback(
    async (email: string) => {
      const auth = await loadFirebase();
      const { sendPasswordResetEmail } = await import("firebase/auth");
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (caught) {
        const authError = toAuthError(caught);
        // Bunday pochta yo'qligini oshkor qilmaymiz — javob bir xil
        if (authError.code !== "wrongCredentials") throw authError;
      }
    },
    [loadFirebase],
  );

  const resendVerification = useCallback(async () => {
    const auth = await loadFirebase();
    const { sendEmailVerification } = await import("firebase/auth");
    if (!auth.currentUser) throw new AuthError("generic");
    try {
      await sendEmailVerification(auth.currentUser);
    } catch (caught) {
      throw toAuthError(caught);
    }
  }, [loadFirebase]);

  const reloadUser = useCallback(async () => {
    const auth = await loadFirebase();
    const current = auth.currentUser;
    if (!current) return false;
    await current.reload();
    await current.getIdToken(true);
    await syncFirebaseUser(auth.currentUser);
    return !!auth.currentUser?.emailVerified;
  }, [loadFirebase, syncFirebaseUser]);

  const signInTelegram = useCallback(async (data: TelegramWidgetUser) => {
    try {
      const response = await apiFetch<{ token: string; user: ServerUser }>("/api/auth/telegram-widget", {
        method: "POST",
        auth: false,
        body: data,
      });
      // Bir vaqtning o'zida ikki xil hisob bo'lmasin
      await authRef.current?.signOut().catch(() => {});
      const tgUser = { provider: "telegram", email_verified: false, ...response.user, name: response.user.name || data.first_name, is_admin: !!response.user.is_admin, synced: true } as AuthUser;
      storage.set(STORAGE.tgToken, response.token);
      storage.set(TG_USER_KEY, JSON.stringify(tgUser));
      setUser(tgUser);
      setStatus("authenticated");
      setError(null);
    } catch (caught) {
      throw toAuthError(caught);
    }
  }, []);

  const signOut = useCallback(async () => {
    storage.remove(STORAGE.tgToken);
    storage.remove(TG_USER_KEY);
    storage.remove(STORAGE.firebaseSigned);
    await authRef.current?.signOut().catch(() => {});
    setUser(null);
    setStatus("guest");
    setError(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      error,
      signInGoogle,
      signInEmail,
      registerEmail,
      resetPassword,
      resendVerification,
      reloadUser,
      signInTelegram,
      signOut,
      getToken,
    }),
    [user, status, error, signInGoogle, signInEmail, registerEmail, resetPassword, resendVerification, reloadUser, signInTelegram, signOut, getToken],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth faqat AuthProvider ichida ishlatiladi");
  return value;
}
