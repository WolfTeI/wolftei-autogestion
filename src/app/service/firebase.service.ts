import { Injectable, signal } from '@angular/core';
import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth, onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { environment } from '../../environments/environment';

/**
 * Servicio centralizado únicamente para la inicialización de Firebase Authentication.
 * Toda lectura y escritura en Firestore reside exclusivamente en el backend nativo Rust.
 */
@Injectable({
  providedIn: 'root',
})
export class FirebaseService {
  public readonly app: FirebaseApp;
  public readonly auth: Auth;

  public readonly currentUser = signal<FirebaseUser | null>(null);
  public readonly authInitialized = signal<boolean>(false);

  constructor() {
    this.app = getApps().length ? getApp() : initializeApp(environment.firebase);
    this.auth = getAuth(this.app);

    onAuthStateChanged(this.auth, (user) => {
      this.currentUser.set(user);
      this.authInitialized.set(true);
    });
  }
}
