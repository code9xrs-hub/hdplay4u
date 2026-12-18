# Animora – setup (GitHub Actions build)

1. Create a GitHub repository and push this whole project folder (the keystore and
   `keystore.properties` are git-ignored on purpose – do NOT commit them).
2. In the repo: Settings → Secrets and variables → Actions → New repository secret. Add:

   | Secret name         | Value                                              |
   |---------------------|----------------------------------------------------|
   | KEYSTORE_BASE64     | the single line inside `animora-release.jks.base64.txt` |
   | KEYSTORE_PASSWORD   | see SECRETS.txt                                    |
   | KEY_ALIAS           | animora                                            |
   | KEY_PASSWORD        | see SECRETS.txt                                    |

3. Make sure no old workflow step writes a `keystore.properties` pointing to
   `.github/nh-release.jks` – delete such steps/files. `.github/workflows/build.yml` replaces them.
4. Push, or run Actions → "Build Animora" → Run workflow.
5. Download the signed APK / AAB from the run's **Artifacts** (Animora-release).

Local build: keep `animora-release.jks` + `keystore.properties` in the project root, then
`./gradlew assembleRelease` (signed APK in `app/build/outputs/apk/release/`).

Back up the keystore and passwords – losing them means you can never update the app on Google Play.
