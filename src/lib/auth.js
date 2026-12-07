import { createContext, createElement, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { ref, set } from 'firebase/database';
import { auth, db } from './firebase.js';

const AuthContext = createContext(null);

export function mapAuthError(err) {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 8 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'No internet connection. Check your network and try again.';
    default:
      return err?.message || 'Something went wrong. Please try again.';
  }
}

export async function signUp(email, password) {
  if (!auth || !db) throw new Error('Firebase is not configured.');
  if (password.length < 8) {
    const err = new Error('Password must be at least 8 characters.');
    err.code = 'auth/weak-password';
    throw err;
  }

  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);

  // Create private user profile in Realtime Database
  await set(ref(db, `users/${cred.user.uid}/profile`), {
    email: cred.user.email,
    createdAt: Date.now(),
  });

  // Send verification email (user can still use the app while unverified)
  await sendEmailVerification(cred.user);
  return cred.user;
}

export async function logIn(email, password) {
  if (!auth) throw new Error('Firebase is not configured.');
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function logOut() {
  if (!auth) return;
  await signOut(auth);
}

export async function resetPassword(email) {
  if (!auth) throw new Error('Firebase is not configured.');
  await sendPasswordResetEmail(auth, email.trim());
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(auth));

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return () => {};
    }
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  async function refreshUser() {
    if (!auth?.currentUser) return null;
    await auth.currentUser.reload();
    setUser({ ...auth.currentUser });
    return auth.currentUser;
  }

  return createElement(
    AuthContext.Provider,
    {
      value: {
        user,
        loading,
        signUp,
        logIn,
        logOut,
        resetPassword,
        refreshUser,
      },
    },
    children
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
