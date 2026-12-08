# Voice setup

## Current app behavior

The app uses `expo-speech` and the voice installed on the user's device or browser. It sends the exact text shown on screen to the device's Thai speech engine. No Google Cloud account, Vercel secret, network request, or additional app package is required for playback.

Voice availability and quality vary by device. A Thai voice must be installed; Google does not guarantee a native Isan accent. On physical iOS devices, Expo Speech is muted when the hardware silent switch is on. Long text is split to fit the platform's speech input limit.

The Google Cloud endpoint and setup steps below are retained for possible future use only. The current app does not call that endpoint.

## Optional Google Cloud endpoint (not used by the app)

1. Select or create a Google Cloud project.
2. Enable the Cloud Text-to-Speech API and configure billing. Review Google's current pricing before use.
3. Create a service account and grant it the **Cloud Text-to-Speech User** role.
4. Create a JSON key for the service account and download the JSON file.
5. In Vercel, open the project settings and add `GOOGLE_TTS_SERVICE_ACCOUNT_JSON`. Paste the complete contents of the downloaded JSON file and mark the variable as a Secret. Select Production and Preview as needed.
6. Redeploy the project so the serverless function receives the new secret.

Never commit the service-account JSON, expose it through an `EXPO_PUBLIC_` variable, or send it in chat. The key must remain server-side.

The endpoint uses Google's `th-TH-Neural2-C` voice. It splits long text within the Cloud TTS per-request limit and joins the returned MP3 data. Text over 60,000 UTF-8 bytes is rejected. Calling it directly may incur charges.
