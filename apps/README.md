# TrancheSync phone apps

Two apps that open your live TrancheSync site:

- **`android/`** is the Google Play app. It runs the site full screen in Chrome (a *Trusted Web Activity*), so sign-in, uploads and downloads work exactly as on the website.
- **`ios/`** is the App Store app for iPhone and iPad. It runs the site in a native app (Capacitor), with additions for Apple:
  - Sign-in opens in Apple's secure sign-in sheet.
  - Saving a file opens the share sheet.
  - Documents can be photographed with the camera.
  - The app shows an offline screen when there is no connection.

Both apps show your site, so a change to the site reaches both apps at once, without a new app version. You only send a new version to the stores when something in `apps/` changes.

GitHub Actions builds both apps (the **Phone apps** workflow), so you do not need a Mac or Android Studio.

## The app icon

The icon follows the phone's light or dark setting:

| | Light | Dark |
|---|---|---|
| **iPhone and iPad** (iOS 18 or later) | Blue gradient | Black background, the same white mark. In the *Tinted* icon style, the mark takes the tint. |
| **Android** | Blue gradient | Black background, in launchers that follow dark mode. With *Themed icons* turned on (Android 13 or later), the mark follows the wallpaper colours. |

`tools/make-icons.mjs` draws every icon, splash screen and store graphic from one design. Run it again after changing the design.

## What you need

- **Your site running on Render**, at the address in `site.json`. It is `https://tranchesync-ai.onrender.com` now.
- **For Google Play:** a [Google Play developer account](https://play.google.com/console/signup). It costs $25 once.
- **For the App Store:** the [Apple Developer Program](https://developer.apple.com/programs/enroll/). It costs $99 a year.

### Before the first upload: check `site.json`

- **`url`:** your site.
  - If you move to your own domain, change it here and run `node apps/tools/set-site.mjs`.
  - Or set the repository variable `APP_SITE_URL`.
  - Either way, send the stores a new app version.
- **`appId`:** the app's permanent ID in both stores, `com.tranchesync.app`.
  - It cannot change after the first upload.
  - If you change it, also set `ANDROID_PACKAGE` on the server to match.

---

## Google Play (Android)

### 1. Make an upload key (once)

Google Play only accepts app bundles signed with your own *upload key*.

1. On a computer with Java (or Android Studio), run:

   ```bash
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Choose a password, and keep `upload.jks` and the password somewhere safe. If you lose them, Google Play support can reset the upload key.

3. Turn the file into text for GitHub:
   - On a Mac: `base64 -i upload.jks | pbcopy`
   - On Linux: `base64 -w0 upload.jks`

4. In GitHub, add these repository secrets (Settings, then Secrets and variables, then Actions, then **New repository secret**):

   | Secret | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | the text from step 3 |
   | `ANDROID_KEYSTORE_PASSWORD` | the password |
   | `ANDROID_KEY_ALIAS` | `upload` |
   | `ANDROID_KEY_PASSWORD` | the password, again |

### 2. Build the app

1. In GitHub, open **Actions**, then **Phone apps**, then **Run workflow**.
2. When it finishes, download **android-app** from the run page. It holds:
   - `app-release.aab`, the bundle for Google Play.
   - `app-debug.apk`, which you can install on an Android phone to try the app.

Each build gets a higher version number automatically, as Google Play requires.

### 3. Create the app in Play Console

1. **Create app:**
   - Name: TrancheSync.
   - Type: App.
   - Price: Free.
2. **Store listing:**
   - Use `store/google-play-icon-512.png` and `store/google-play-feature-graphic.png`.
   - Use the screenshots in `store/screenshots/google-play/`.
3. **App content:**
   - *Privacy policy:* `https://<your site>/privacy.html`. Fill in the bracketed parts of `public/privacy.html` first.
   - *Data safety:* the app collects:
     - Email address and name (for the account).
     - Files and documents (the ones people add).
     - All of it is encrypted in transit, nothing is shared for advertising, and people can ask for deletion.
   - *Account deletion:* the URL is `https://<your site>/privacy.html#delete`.
   - *App access:* "Example documents and the sample batch work without an account. To try the free document check, sign up with an email code or Google."
4. **Testing:**
   1. Upload `app-release.aab` to **Internal testing** first, and try it.
   2. A new personal developer account must then run a **closed test** with at least 12 testers for 14 days before it can publish to everyone. Organisation accounts can go straight to **Production**.

### 4. Remove the browser bar

Android shows the site full screen only when the site names the app's signing keys. Until then, a thin address bar shows at the top.

1. In Play Console, open **Test and release**, then **App integrity**. Copy the **SHA-256 certificate fingerprint** of the *App signing key*.
2. Copy the upload key's fingerprint too. It is shown in the summary of each **Phone apps** run.
3. In Render, open **Environment** and add both, with a comma between them:

   `ANDROID_CERT_SHA256 = AA:BB:...:99, CC:DD:...:11`

4. Redeploy.
5. Check that `https://<your site>/.well-known/assetlinks.json` lists them.

---

## App Store (iPhone and iPad)

### 1. Sign in with Apple (needed for the App Store)

Apple requires *Sign in with Apple* in any iPhone app that offers Google or another sign-in. Until you set it up, the iPhone app offers email-code sign-up only.

1. In the Apple Developer site, open **Certificates, Identifiers & Profiles**.
2. Under **Identifiers**, add an **App ID**:
   - Bundle ID: `com.tranchesync.app`.
   - Tick **Sign in with Apple**.
3. Under **Identifiers**, add a **Services ID**:
   - Identifier: for example `com.tranchesync.web`.
   - Tick **Sign in with Apple**, then click **Configure**.
   - Primary App ID: `com.tranchesync.app`.
   - Domain: your site's host, for example `tranchesync-ai.onrender.com`.
   - Return URL: `https://<your site>/auth/apple/callback`.
4. Under **Keys**, add a key:
   - Tick **Sign in with Apple**, configured with that App ID.
   - Download the `.p8` file. You can only download it once.
   - Note the **Key ID**.
5. In Render, open **Environment**, add these, then redeploy:

   | Key | Value |
   |---|---|
   | `APPLE_SERVICES_ID` | the Services ID, for example `com.tranchesync.web` |
   | `APPLE_TEAM_ID` | your Team ID, shown at the top right of the developer site |
   | `APPLE_KEY_ID` | the Key ID |
   | `APPLE_PRIVATE_KEY` | everything in the `.p8` file, including the BEGIN and END lines |

Sign in with Apple then also appears on the website.

### 2. Let GitHub build and upload the app

1. In **App Store Connect**, open **Apps**, then **+**, then **New App**:
   - Platform: iOS.
   - Name: TrancheSync.
   - Bundle ID: `com.tranchesync.app`.
   - SKU: any, such as `tranchesync`.
2. In **App Store Connect**, open **Users and Access**, then **Integrations**, then **App Store Connect API**.
   - Generate a **Team Key** with **Admin** access. Admin access lets GitHub make the signing certificates.
   - Download the `.p8` file, and note the **Key ID** and the **Issuer ID**.
3. In GitHub, add these repository secrets:

   | Secret | Value |
   |---|---|
   | `ASC_KEY_ID` | the Key ID |
   | `ASC_ISSUER_ID` | the Issuer ID |
   | `ASC_KEY_P8` | everything in that `.p8` file |
   | `APPLE_TEAM_ID` | your Team ID |

4. Run the **Phone apps** workflow.
   - The iPhone app is signed and sent to **TestFlight**.
   - After about 15 minutes it shows in App Store Connect.
   - Install the **TestFlight** app on your iPhone to try it.

### 3. Submit for review

In App Store Connect, open the app's version page:

- **Screenshots:** use the ones in `store/screenshots/app-store/` (iPhone 6.9-inch and iPad 13-inch).
- **Privacy policy URL:** `https://<your site>/privacy.html`.
- **App Privacy:** the app collects:
  - Email address and name, linked to the person, for app functionality.
  - Other user content (the documents), linked to the person, for app functionality.
  - No tracking.
- **Sign-In Information for review:** "No account is needed to try the example documents and the sample batch. To check a document of your own, sign up with Sign in with Apple or an email code. Each email gets one free document check."
- **Build:** pick the build from TestFlight, then **Submit for Review**.

**Encryption:** the app only uses standard HTTPS. It says so in its settings, so App Store Connect does not ask about export compliance.

---

## Store rules this follows

- **No buying in the apps.** Inside the apps, the plans page, prices and "get a plan" prompts are hidden. People who used their free check are told their account has no plan for more documents.
  - This keeps within Apple's rule 3.1.1 and Google Play's payments policy.
  - If you start selling plans inside the apps, they must use Apple's and Google's in-app purchase.
- **Sign in with Apple** comes first in the iPhone app whenever another sign-in is offered there (Apple rule 4.8).
- **Account deletion:**
  - People can delete their account from the app's account menu (Apple rule 5.1.1).
  - There is a web page explaining it (Google Play's account deletion rule).
  - Deleting also ends the Sign in with Apple link.
- **Sign-in:** Google and the others refuse to sign in inside an app's web view.
  - On iPhone, sign-in opens Apple's sign-in sheet.
  - The site then hands the sign-in back to the app with a one-time code and a secret that only the app holds.
  - On Android, the app runs in Chrome itself.

**A note on Apple review:** Apple sometimes turns down apps that mainly show a website (rule 4.2). This app adds native sign-in, the share sheet, camera capture and an offline screen. If Apple still asks for more, the reply in App Store Connect will say what. Bring it back here and it can be added.

## Files

| Path | What it is |
|---|---|
| `site.json` | Site address, app ID, name and version, for both apps |
| `tools/set-site.mjs` | Writes `site.json` into both projects. Run it after editing `site.json`. |
| `tools/make-icons.mjs` | Draws the icons, splash screens and store graphics (needs Playwright) |
| `tools/screenshots.mjs` | Takes the store screenshots from the site with the sample batch (needs Playwright) |
| `android/` | Android Studio / Gradle project |
| `ios/` | Capacitor project. `ios/ios/App/App.xcodeproj` opens in Xcode after `npm install && npm run sync` in `apps/ios`. |
| `store/` | Store icons, feature graphic and screenshots |
