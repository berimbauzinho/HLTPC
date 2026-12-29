const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const output = path.resolve('dist');
const MAX_PAGES_ASSET_BYTES = 24 * 1024 * 1024;
const isCloudflarePages = process.env.CF_PAGES === '1';
const skipAllMaps3d = process.env.SKIP_MAPS_3D === '1';

execFileSync(process.execPath, [path.resolve('tools/compute-deep-analytics.mjs'), path.resolve('assets/deep-analytics.json')], { stdio: 'inherit' });

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
for (const name of ['index.html', 'styles.css', 'refinements.css', 'viewer.css', 'leetify-ui.css', 'app.js', 'roles.js', 'deep-stats.js', 'demo-theater.js', 'demo-3d.js', 'demo-analyzer.js', 'community.js', 'community.css', 'data.js', 'data-2025.js', 'assets', 'admin']) {
  fs.cpSync(path.resolve(name), path.join(output, name), {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(process.cwd(), src).replace(/\\/g, '/');
      if (skipAllMaps3d && rel.startsWith('assets/maps-3d')) {
        return false;
      }
      if (isCloudflarePages && rel.startsWith('assets/maps-3d/')) {
        const stat = fs.statSync(src);
        if (stat.isFile() && stat.size > MAX_PAGES_ASSET_BYTES) {
          console.warn(`Ignorando ${rel} no dist/ do Pages (${(stat.size / (1024 * 1024)).toFixed(1)} MiB > 24 MiB; sirva via R2 MAPS_3D).`);
          return false;
        }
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

/assets/agents-3d/*
  Cache-Control: public, max-age=31536000, immutable

/assets/weapons-3d/*
  Cache-Control: public, max-age=31536000, immutable

/assets/sounds-3d/*
  Cache-Control: public, max-age=31536000, immutable

/assets/vendor/*
  Cache-Control: public, max-age=31536000, immutable

/assets/stickers/*
  Cache-Control: public, max-age=31536000, immutable

/assets/brands/*
  Cache-Control: public, max-age=31536000, immutable

/assets/weapons/*
  Cache-Control: public, max-age=31536000, immutable

/assets/cs2-icons/*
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
