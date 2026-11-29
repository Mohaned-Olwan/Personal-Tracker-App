// Lets the same code deploy to two places:
//  - GitHub Pages: https://mohaned-olwan.github.io/Personal-Tracker-App/  (default baseUrl)
//  - Cloudflare Pages: https://<name>.pages.dev/  (set EXPO_BASE_URL=/ in Cloudflare build settings)
module.exports = ({ config }) => {
  const env = process.env.EXPO_BASE_URL;
  const baseUrl = env === undefined ? config.experiments?.baseUrl ?? '' : env === '/' ? '' : env.replace(/\/$/, '');
  return { ...config, experiments: { ...config.experiments, baseUrl } };
};
