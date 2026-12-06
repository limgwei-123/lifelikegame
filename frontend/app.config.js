module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    // Public OAuth audience. Android client is identified by package + SHA-1.
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ??
      '401067471890-o9h0dnmrfdjv7kmm2i4pckduf8e0fjqe.apps.googleusercontent.com'
  },
  plugins: [
    ...(config.plugins ?? []).filter(
      plugin =>
        (Array.isArray(plugin) ? plugin[0] : plugin) !==
        'expo-build-properties'
    ),
    [
      'expo-build-properties',
      {
        android: {
          usesCleartextTraffic:
            process.env.APP_VARIANT === 'preview'
        }
      }
    ]
  ]
});
