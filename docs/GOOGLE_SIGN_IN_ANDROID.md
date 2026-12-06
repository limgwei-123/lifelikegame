# Google sign-in on Android

## Configuration

The app uses Android Credential Manager through `react-native-nitro-google-signin`.
It sends only the Google ID token to the backend; the backend verifies it and
returns the existing Lifelikegame session token. No Firebase project, Google API
access permissions, client secret or Google refresh token is required.

`frontend/app.config.js` supplies the public Web OAuth client ID through
`extra.googleWebClientId`. Override it with `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`
when using another Google Cloud project. The backend `GOOGLE_WEB_CLIENT_ID`
must match it. Do not substitute the Android client ID for this audience.

The Android OAuth client in the same Google Cloud project must match:

- Package: `com.lifelikegame.app`
- SHA-1 of the APK's signing certificate. The current EAS preview certificate:
  `ED:BD:79:F2:24:23:DF:EB:99:A6:CF:AC:47:71:7B:09:D5:7A:22:D4`
- Android client ID:
  `401067471890-s7h2tfvpss7e83e2a75a7b061puot548.apps.googleusercontent.com`

The Android client is selected by Google from the package and signing
certificate; it is not passed to the backend. A local debug build or future
Google Play App Signing certificate needs its own matching Android OAuth client.
If the consent app is in testing, add the intended test accounts in Google Cloud.

The two native libraries are Android-autolinked. With explicit Web client ID and
no Firebase, no `google-services.json` or Google Services Gradle plugin is needed.
The upstream Expo plugin's additional changes concern Firebase and iOS. This
Android-only integration does not invent an iOS client ID or URL scheme.
Google login remains unavailable on iOS until its OAuth/native setup is added.

## Build and test

Adding native libraries requires a **new APK**. Metro refresh, JS export and
Expo Go do not install native modules. In `frontend`, use the existing profile:

```powershell
npx eas-cli build --platform android --profile preview
```

Build/upload is a separate manual step; this implementation does not start an
EAS build. Keep the backend running at the reachable URL in `eas.json` for LAN
testing. Production must use the deployed HTTPS API.

The published library compatibility table does not yet list this project's
React Native 0.88. The package's peer range accepts it and JS export/autolinking
can be checked locally, but those checks do not prove native compilation or
device compatibility. A successful native build and the following device tests
are the remaining acceptance gates; do not disable compatibility checks or
downgrade the project to bypass a native build error.

1. New Google email: tap Continue with Google, choose an account, enter Home;
   close/reopen the app and verify the same profile and progress remain.
2. Cancel the chooser: stay on login without an error. Retry or use password
   login. Sign out, then choose another Google account; never restore the old
   account automatically.
3. Existing password email: Google sign-in prompts password login first.
   Tap the Google icon at the right of the Me profile card and choose the same Google email, without repeating
   the password. Verify linked status and unchanged points/profile. Sign out
   and verify both password and Google sign-in enter that same account.
4. Different Google email, unavailable Play services, offline
   API and invalid/rejected token: actionable feedback, no silent merge, and no
   loss of the current app session merely because Google verification failed.
5. Google-only account: Me → Change password offers email-code password setup
   without asking for a nonexistent current password. Finish the existing
   recovery flow, sign in with the new password, then verify Google still works.
6. Sign out opens a centered confirmation; Cancel keeps the session. The profile
   card's Google control shows the verified Google photo after sign-in/binding;
   missing/failed photos use the Google icon. The app's chosen avatar is unchanged.
   Tap the linked photo to open centered unlink confirmation directly.
   Unlink keeps all app data. Google-only accounts
   must set a password first. After unlink, password login works and Google
   login requires explicit linking again, rather than creating another account.

Browser previews show a disabled Google icon; the native chooser is unavailable
there. Unit tests substitute only this external native
boundary. Browser tests use the real preview API for ordinary password login
and `/auth/methods`; linked/passwordless layout flags are explicitly mocked.
Neither is a claim of real Google sign-in acceptance.

Official references: [Expo](https://docs.expo.dev/guides/google-authentication/),
[library setup](https://react-native-nitro-google-sign-in.github.io/docs/setup/expo/),
[library compatibility](https://react-native-nitro-google-sign-in.github.io/docs/getting-started/compatibility/).
