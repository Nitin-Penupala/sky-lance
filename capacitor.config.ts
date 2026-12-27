import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'in.skylance.game',
  appName: 'Sky Lance',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
    backgroundColor: '#0d1117',
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
