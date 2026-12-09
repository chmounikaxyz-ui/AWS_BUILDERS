'use client'

import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app'
import {
  createUserWithEmailAndPassword,
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId,
  )
}

function getFirebaseApp(): FirebaseApp {
  return getApps().length ? getApp() : initializeApp(firebaseConfig)
}

export function getFirebaseAuth(): Auth {
  return getAuth(getFirebaseApp())
}

export async function firebaseSignInEmail(email: string, password: string): Promise<string> {
  const auth = getFirebaseAuth()
  const cred = await signInWithEmailAndPassword(auth, email, password)
  return cred.user.getIdToken()
}

export async function firebaseSignUpEmail(name: string, email: string, password: string): Promise<string> {
  const auth = getFirebaseAuth()
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  await updateProfile(cred.user, { displayName: name })
  return cred.user.getIdToken(true)
}

export async function firebaseSignInGoogle(): Promise<{ idToken: string; name: string; email: string }> {
  const auth = getFirebaseAuth()
  const provider = new GoogleAuthProvider()
  const cred = await signInWithPopup(auth, provider)
  const idToken = await cred.user.getIdToken()
  return {
    idToken,
    name: cred.user.displayName || cred.user.email?.split('@')[0] || 'Member',
    email: cred.user.email || '',
  }
}

export async function firebaseResetPassword(email: string): Promise<void> {
  const auth = getFirebaseAuth()
  await sendPasswordResetEmail(auth, email)
}

export async function firebaseSignOut(): Promise<void> {
  if (!isFirebaseConfigured()) return
  const auth = getFirebaseAuth()
  await signOut(auth)
}

export async function firebaseDeleteCurrentUser(): Promise<void> {
  if (!isFirebaseConfigured()) return
  const auth = getFirebaseAuth()
  if (auth.currentUser) {
    await deleteUser(auth.currentUser)
  }
}
