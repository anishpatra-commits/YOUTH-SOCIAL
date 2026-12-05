import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  checkHandleAvailable,
  normalizeHandleInput,
  sha256BrowserHex,
  type AccountRole,
} from '../lib/linkStorage';
import type { DemoRole } from '../lib/studyStorage';

export interface UserProfile {
  uid: string;
  full_name: string;
  id_name: string;
  display_handle: string;
  email: string;
  role: AccountRole;
  age_band: '14-15' | '16-17' | 'parent_guardian' | 'educator';
  institution_name: string;
  school_code: string;
  onboarding_complete: boolean;
  active_demo_role: DemoRole;
  consent_state: 'demo_verified' | 'pending' | 'verified';
}

export interface OnboardingSubmission {
  fullName: string;
  idName: string;
  role: AccountRole;
  ageBand?: '14-15' | '16-17';
  institutionName?: string;
  schoolCode?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  needsOnboarding: boolean;
  isLocalDemoEnabled: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  switchDemoRole: (role: DemoRole) => Promise<void>;
  setAgeBand: (ageBand: '14-15' | '16-17') => Promise<void>;
  completeOnboarding: (payload: OnboardingSubmission) => Promise<void>;
  checkHandleAvailability: (rawHandle: string) => Promise<{
    normalized: string;
    valid: boolean;
    available: boolean;
    reason?: string;
  }>;
  getIdToken: () => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function computeIsLocalDemoEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return import.meta.env.DEV || host === 'localhost' || host === '127.0.0.1';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const isLocalDemoEnabled = useMemo(() => computeIsLocalDemoEnabled(), []);

  useEffect(() => {
    let unsubProfile: (() => void) | undefined;

    void getRedirectResult(auth).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Google sign-in redirect failed.';
      setAuthError(msg);
    });

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);

      if (unsubProfile) {
        unsubProfile();
        unsubProfile = undefined;
      }

      if (!nextUser) {
        setProfile(null);
        setNeedsOnboarding(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      const userRef = doc(db, 'users', nextUser.uid);

      unsubProfile = onSnapshot(
        userRef,
        (snap) => {
          if (!snap.exists()) {
            setProfile(null);
            setNeedsOnboarding(true);
            setLoading(false);
            return;
          }
          const data = snap.data() as Partial<UserProfile>;
          const isComplete =
            data.onboarding_complete === true &&
            typeof data.id_name === 'string' &&
            data.id_name.length >= 3 &&
            (data.role === 'student' || data.role === 'parent' || data.role === 'school');

          if (!isComplete) {
            setProfile(data as UserProfile);
            setNeedsOnboarding(true);
            setLoading(false);
            return;
          }

          setProfile(data as UserProfile);
          setNeedsOnboarding(false);
          setLoading(false);
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, `users/${nextUser.uid}`);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          const rMsg =
            redirectErr instanceof Error ? redirectErr.message : 'Google sign-in failed.';
          setAuthError(rMsg);
          return;
        }
      }
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not authorized for Firebase Google Sign-In. Add localhost to Firebase Console → Authentication → Settings → Authorized domains.'
        );
        return;
      }
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(msg);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const completeOnboarding = async (payload: OnboardingSubmission) => {
    if (!user) throw new Error('Please sign in first.');
    const fullName = payload.fullName.trim().slice(0, 80);
    if (!fullName) {
      throw new Error('Please enter your Full Name.');
    }

    const cleanHandle = normalizeHandleInput(payload.idName);
    const handleCheck = await checkHandleAvailable(cleanHandle);
    if (!handleCheck.valid || !handleCheck.available) {
      throw new Error(handleCheck.reason || 'That ID Name is unavailable.');
    }

    const userEmail = (user.email || '').trim().toLowerCase();
    if (!userEmail) {
      throw new Error('A verified Google email address is required.');
    }
    const emailHash = await sha256BrowserHex(userEmail);

    const role = payload.role;
    const ageBand: UserProfile['age_band'] =
      role === 'student'
        ? payload.ageBand === '16-17'
          ? '16-17'
          : '14-15'
        : role === 'parent'
        ? 'parent_guardian'
        : 'educator';

    const institutionName =
      role === 'school' ? (payload.institutionName || '').trim().slice(0, 120) : '';
    const schoolCode = role === 'school' ? (payload.schoolCode || '').trim().slice(0, 40) : '';
    if (role === 'school' && !institutionName) {
      throw new Error('Please enter your Institution or School Name.');
    }

    const defaultDemoRole: DemoRole =
      role === 'student' ? 'teen' : role === 'parent' ? 'parent' : 'school';

    const userRef = doc(db, 'users', user.uid);
    const existingSnap = await getDoc(userRef);

    const batch = writeBatch(db);
    batch.set(doc(db, 'handles', cleanHandle), {
      handle: cleanHandle,
      owner_id: user.uid,
      role,
      full_name: fullName,
      age_band: ageBand,
      created_at: serverTimestamp(),
    });

    batch.set(doc(db, 'email_directory', emailHash), {
      email_hash: emailHash,
      owner_id: user.uid,
      id_name: cleanHandle,
      role,
      full_name: fullName,
      created_at: serverTimestamp(),
    });

    const userPayload = {
      uid: user.uid,
      full_name: fullName,
      id_name: cleanHandle,
      display_handle: `@${cleanHandle}`,
      email: userEmail.slice(0, 160),
      role,
      age_band: ageBand,
      institution_name: institutionName,
      school_code: schoolCode,
      onboarding_complete: true,
      active_demo_role: defaultDemoRole,
      consent_state: role === 'student' ? 'demo_verified' : 'verified',
      updated_at: serverTimestamp(),
    };

    if (existingSnap.exists()) {
      batch.update(userRef, userPayload);
    } else {
      batch.set(userRef, {
        ...userPayload,
        created_at: serverTimestamp(),
      });
    }

    // Only provision self-preview family link for Students in local dev/testing mode
    if (isLocalDemoEnabled && role === 'student') {
      const familyLinkRef = doc(db, 'parent_links', `${user.uid}_family`);
      const existingFamilyLinks = await getDocs(
        query(collection(db, 'parent_links'), where('parent_id', '==', user.uid))
      );
      if (!existingFamilyLinks.docs.some((d) => d.id === `${user.uid}_family`)) {
        batch.set(familyLinkRef, {
          parent_id: user.uid,
          teen_id: user.uid,
          relationship_status: 'verified',
          demo_mode: true,
          verified_at: serverTimestamp(),
          created_at: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  };

  const switchDemoRole = async (role: DemoRole) => {
    if (!user || !isLocalDemoEnabled) return;
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        active_demo_role: role,
        updated_at: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const setAgeBand = async (ageBand: '14-15' | '16-17') => {
    if (!user) return;
    const path = `users/${user.uid}`;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        age_band: ageBand,
        updated_at: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const getIdToken = async () => {
    if (!auth.currentUser) {
      throw new Error('Please sign in first.');
    }
    return auth.currentUser.getIdToken();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        needsOnboarding,
        isLocalDemoEnabled,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        switchDemoRole,
        setAgeBand,
        completeOnboarding,
        checkHandleAvailability: checkHandleAvailable,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
