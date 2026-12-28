const fs = require('node:fs');
const path = require('node:path');
const output = path.resolve('dist');
const isCloudflarePages = process.env.CF_PAGES === '1' || process.env.SKIP_MAPS_3D === '1';

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const name of ['index.html', 'styles.css', 'refinements.css', 'viewer.css', 'leetify-ui.css', 'app.js', 'demo-theater.js', 'demo-3d.js', 'demo-analyzer.js', 'community.js', 'community.css', 'data.js', 'data-2025.js', 'assets', 'admin']) {
  fs.cpSync(path.resolve(name), path.join(output, name), {
    recursive: true,
    filter: (src) => {
      if (isCloudflarePages && path.relative(process.cwd(), src).replace(/\\/g, '/').startsWith('assets/maps-3d')) {
        return false;
      }
      return true;
    }
  });
}
fs.copyFileSync('netlify/functions/demo-series.mjs', path.join(output, 'admin/demo-series.mjs'));

const cloudflareHeaders = `/assets/replays/*
  Cache-Control: public, max-age=31536000, immutable

/assets/maps-3d/*
  Cache-Control: public, max-age=31536000, immutable

/assets/vendor/*
  Cache-Control: public, max-age=31536000, immutable

/assets/stickers/*
  Cache-Control: public, max-age=31536000, immutable

/assets/brands/*
  Cache-Control: public, max-age=31536000, immutable

/assets/weapons/*
  Cache-Control: public, max-age=31536000, immutable

/assets/taca-henrique/*
  Cache-Control: public, max-age=31536000, immutable

/assets/awards/*
  Cache-Control: public, max-age=31536000, immutable

/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
`;
fs.writeFileSync(path.join(output, '_headers'), cloudflareHeaders, 'utf8');
console.log('Site público preparado em dist (com _headers Cloudflare); dados locais, ferramentas e código do servidor não são publicados.');
