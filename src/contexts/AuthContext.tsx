import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { upsertUserProfile } from '../lib/curriculumService.ts';
import { auth, googleProvider, isBootstrapSuperAdminEmail } from '../lib/firebase.ts';
import type { UserProfile } from '../types/curriculum.ts';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  isEmailVerified: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, name: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  clearAuthError: () => void;
  logout: () => Promise<void>;
  refreshProfile: (next: Partial<UserProfile>) => void;
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled yet. Enable Email/Password in Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for sign-in yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
    case 'auth/popup-closed-by-user':
      return '';
    default:
      return 'Unable to sign in right now. Please check your details and try again.';
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [tokenEmailVerified, setTokenEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const hydrateSignedInUser = async (user: User, isCancelled?: () => boolean) => {
    await user.reload().catch(() => undefined);
    const activeUser = auth.currentUser || user;
    await activeUser.getIdToken(true).catch(() => undefined);
    const tokenResult = await activeUser.getIdTokenResult().catch(() => null);
    const claimVerified = tokenResult?.claims?.email_verified === true;
    const isBootstrap = isBootstrapSuperAdminEmail(activeUser.email, claimVerified);

    if (activeUser.emailVerified && !claimVerified) {
      console.warn('Auth token email_verified claim is not yet true after refresh.');
    }

    const userProfile = await upsertUserProfile({
      uid: activeUser.uid,
      name: activeUser.displayName || activeUser.email?.split('@')[0] || 'Learner',
      email: activeUser.email || '',
      isBootstrapSuperAdmin: isBootstrap,
    });

    if (isCancelled?.()) return claimVerified;
    setTokenEmailVerified(claimVerified);
    setFirebaseUser(activeUser);
    setProfile(userProfile);
    return claimVerified;
  };

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthError(null);
      if (!user) {
        if (!active) return;
        setFirebaseUser(null);
        setProfile(null);
        setTokenEmailVerified(false);
        setAuthReady(true);
        return;
      }
      // Pause downstream Firestore queries until the refreshed JWT & profile are ready
      setAuthReady(false);
      setProfile(null);
      setTokenEmailVerified(false);
      try {
        await hydrateSignedInUser(user, () => !active);
      } catch (err) {
        if (!active) return;
        console.error('Failed to load user profile:', err);
        setFirebaseUser(auth.currentUser || user);
        setAuthError('Signed in, but could not load your learning profile. Please try again.');
      } finally {
        if (active) setAuthReady(true);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const clearAuthError = () => setAuthError(null);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      if (msg) setAuthError(msg);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      const msg = 'Please enter both your email address and password.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
    } catch (err) {
      const msg = mapFirebaseAuthError(err) || 'Sign-in failed.';
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const signUpWithEmail = async (email: string, password: string, name: string) => {
    setAuthError(null);
    const trimmedEmail = email.trim();
    const trimmedName = name.trim();
    if (!trimmedEmail || !password) {
      const msg = 'Please enter your email address and choose a password.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      if (trimmedName) {
        await updateProfile(cred.user, { displayName: trimmedName.slice(0, 120) }).catch(() => undefined);
      }
      await sendEmailVerification(cred.user).catch(() => undefined);
    } catch (err) {
      const msg = mapFirebaseAuthError(err) || 'Could not create account.';
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const resetPassword = async (email: string) => {
    setAuthError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      const msg = 'Enter your email address first so we can send a reset link.';
      setAuthError(msg);
      throw new Error(msg);
    }
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
    } catch (err) {
      const msg = mapFirebaseAuthError(err) || 'Could not send password reset email.';
      setAuthError(msg);
      throw new Error(msg);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;
    try {
      return await hydrateSignedInUser(current);
    } catch (err) {
      console.error('Failed to refresh verification status:', err);
      return false;
    }
  };

  const logout = async () => {
    await signOut(auth);
    setProfile(null);
    setTokenEmailVerified(false);
  };

  const refreshProfile = (next: Partial<UserProfile>) => {
    setProfile((prev) => (prev ? { ...prev, ...next } : prev));
  };

  // Match firestore.rules: isAdmin() and isStaff() strictly require email_verified == true in the JWT
  const isEmailVerified = tokenEmailVerified;

  const isAdmin =
    isEmailVerified &&
    (profile?.role === 'super_admin' ||
      profile?.role === 'admin' ||
      isBootstrapSuperAdminEmail(firebaseUser?.email, isEmailVerified));

  const isStaff = isEmailVerified && (isAdmin || profile?.role === 'teacher');

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        authError,
        isEmailVerified,
        isAdmin,
        isStaff,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        resetPassword,
        resendVerificationEmail,
        refreshVerificationStatus,
        clearAuthError,
        logout,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
