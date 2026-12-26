import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.note.notebook',
  appName: 'NOTE',
  webDir: 'dist',
  backgroundColor: '#f6f1e7',
  android: {
    allowMixedContent: false,
  },
};

export default config;
