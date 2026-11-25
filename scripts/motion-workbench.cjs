const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { parseArgs } = require('node:util');
const babel = require('@babel/core');
const esbuild = require('esbuild');

const root = path.resolve(path.dirname(process.argv[1]), '..');
const canvasKit = require.resolve('canvaskit-wasm/bin/full/canvaskit.wasm');
const canvasKitScript = require.resolve('canvaskit-wasm/bin/full/canvaskit.js');
const assets = path.join(root, 'assets');
const staticTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };

async function file(response, filename, contentType) {
  const body = await fs.readFile(filename);
  response.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  response.end(body);
}

async function main() {
  const { values } = parseArgs({ options: {
    port: { type: 'string', default: '8237' }, 'no-open': { type: 'boolean' },
  } });
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || port < 1 || port > 65535) throw new Error('Use --port with a port from 1 to 65535.');
  const origin = `http://127.0.0.1:${port}`;
  const bundler = await esbuild.context({
    absWorkingDir: root,
    entryPoints: ['motion-workbench/entry.js'],
    platform: 'browser',
    bundle: true,
    write: false,
    sourcemap: 'inline',
    jsx: 'automatic',
    loader: { '.js': 'jsx' },
    define: { 'process.env.NODE_ENV': '"production"', __DEV__: 'false', global: 'globalThis' },
    alias: {
      'react-native': 'react-native-web',
      'react-native/Libraries/Image/AssetRegistry': 'react-native-web/asset-registry',
    },
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.jsx', '.web.js', '.tsx', '.ts', '.jsx', '.js', '.json'],
    plugins: [{
      name: 'workbench-assets-and-motion',
      setup(build) {
        build.onResolve({ filter: /^(expo-router|@react-native-async-storage\/async-storage)(\/|$)/ }, args => ({
          errors: [{ text: `The standalone workbench cannot import ${args.path}.` }],
        }));
        build.onLoad({ filter: /\.(?:tsx?|jsx?)$/ }, async args => {
          const local = path.relative(root, args.path).replaceAll('\\', '/');
          if (/^(app\/|src\/(?:store|services|features)\/)/.test(local)) {
            return { errors: [{ text: `The standalone workbench cannot import ${local}.` }] };
          }
          if (!/^(src|motion-workbench)\//.test(local)) return undefined;
          const code = await fs.readFile(args.path, 'utf8');
          if (!code.includes('react-native-reanimated')) return undefined;
          const transformed = await babel.transformAsync(code, {
            filename: args.path, configFile: false, babelrc: false,
            parserOpts: { plugins: ['jsx', 'typescript'] },
            plugins: [require.resolve('react-native-worklets/plugin')],
          });
          return {
            contents: transformed.code, loader: /\.[t]sx?$/.test(args.path) ? 'tsx' : 'jsx',
            watchFiles: [args.path],
          };
        });
        build.onLoad({ filter: /\.(png|jpg|ttf)$/ }, args => {
          const relative = path.relative(assets, args.path).replaceAll('\\', '/');
          if (relative.startsWith('../')) return { errors: [{ text: `Asset is outside the workbench asset root: ${relative}` }] };
          return {
            contents: `module.exports = ${JSON.stringify('/assets/' + relative.split('/').map(encodeURIComponent).join('/'))};`,
            loader: 'js',
          };
        });
      },
    }],
  });
  const assetRoot = await fs.realpath(assets);
  const server = http.createServer(async (request, response) => {
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(request.headers.host) || request.method !== 'GET') {
      response.writeHead(403).end();
      return;
    }
    const url = new URL(request.url, origin);
    try {
      if (url.pathname === '/') return await file(response, path.join(root, 'motion-workbench', 'index.html'), 'text/html; charset=utf-8');
      if (url.pathname === '/workbench.css') return await file(response, path.join(root, 'motion-workbench', 'workbench.css'), 'text/css; charset=utf-8');
      if (url.pathname === '/canvaskit.js') return await file(response, canvasKitScript, 'text/javascript; charset=utf-8');
      if (url.pathname === '/canvaskit.wasm') return await file(response, canvasKit, 'application/wasm');
      if (url.pathname === '/workbench.js') {
        const bundle = await bundler.rebuild();
        response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
        return response.end(bundle.outputFiles[0].contents);
      }
      if (url.pathname.startsWith('/assets/')) {
        const requestPath = decodeURIComponent(url.pathname.slice('/assets/'.length));
        const filename = path.resolve(assetRoot, requestPath);
        const type = staticTypes[path.extname(filename)];
        if (type && filename.startsWith(assetRoot + path.sep)) {
          const real = await fs.realpath(filename);
          if (real.startsWith(assetRoot + path.sep)) return await file(response, real, type);
        }
      }
      response.writeHead(404).end('Not found');
    } catch (error) {
      if (error.code === 'ENOENT') response.writeHead(404).end('Asset not found');
      else {
        console.error('Workbench request failed:', error);
        response.writeHead(500).end('Workbench request failed. Check the launcher output.');
      }
    }
  });
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    await bundler.dispose();
    throw error;
  }
  console.log(`Motion Workbench: ${origin}\nRefresh after source changes. Press Ctrl+C to stop.`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    server.close();
    void bundler.dispose().catch(error => {
      console.error('Unable to close the workbench bundler:', error);
      process.exitCode = 1;
    });
  });
  if (!values['no-open']) {
    const command = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const browser = spawn(command, [origin], { stdio: 'ignore' });
    browser.on('error', () => console.error(`Unable to open the browser. Visit ${origin} manually.`));
    browser.unref();
  }
}

main().catch(error => {
  console.error('Motion Workbench did not start:', error.message);
  process.exitCode = 1;
});
