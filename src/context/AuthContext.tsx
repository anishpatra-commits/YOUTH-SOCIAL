import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type { DemoRole } from '../lib/studyStorage';

export interface UserProfile {
  uid: string;
  display_handle: string;
  age_band: '14-15' | '16-17' | 'parent_guardian';
  active_demo_role: DemoRole;
  consent_state: 'demo_verified' | 'pending' | 'verified';
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  switchDemoRole: (role: DemoRole) => Promise<void>;
  setAgeBand: (ageBand: '14-15' | '16-17') => Promise<void>;
  getIdToken: () => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let unsubProfile: (() => void) | undefined;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthError(null);

      if (unsubProfile) {
        unsubProfile();
        unsubProfile = undefined;
      }

      if (!nextUser) {
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        const userRef = doc(db, 'users', nextUser.uid);
        const userSnap = await getDoc(userRef);
        if (!userSnap.exists()) {
          const fallbackHandle =
            nextUser.displayName?.trim().split(/\s+/)[0]?.slice(0, 60) || 'Learner';
          await setDoc(userRef, {
            uid: nextUser.uid,
            display_handle: fallbackHandle,
            age_band: '14-15',
            active_demo_role: 'teen',
            consent_state: 'demo_verified',
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          });
        }

        const familyLinkId = `${nextUser.uid}_family`;
        const linkRef = doc(db, 'parent_links', familyLinkId);
        const linkSnap = await getDoc(linkRef);
        if (!linkSnap.exists()) {
          await setDoc(linkRef, {
            parent_id: nextUser.uid,
            teen_id: nextUser.uid,
            relationship_status: 'verified',
            demo_mode: true,
            verified_at: serverTimestamp(),
            created_at: serverTimestamp(),
          });
        }

        unsubProfile = onSnapshot(
          userRef,
          (snap) => {
            if (snap.exists()) {
              setProfile(snap.data() as UserProfile);
            }
            setLoading(false);
          },
          (error) => {
            handleFirestoreError(error, OperationType.GET, `users/${nextUser.uid}`);
          }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to initialize workspace.';
        setAuthError(msg);
        setLoading(false);
      }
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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setAuthError(msg);
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const switchDemoRole = async (role: DemoRole) => {
    if (!user) return;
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
        loading,
        authError,
        signInWithGoogle,
        signOut,
        switchDemoRole,
        setAgeBand,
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
