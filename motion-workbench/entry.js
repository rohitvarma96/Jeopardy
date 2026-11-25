import { createRoot } from 'react-dom/client';

const host = document.getElementById('root');

Promise.resolve()
  .then(() => globalThis.CanvasKitInit({ locateFile: () => '/canvaskit.wasm' }))
  .then(canvasKit => {
    globalThis.CanvasKit = canvasKit;
    const { App } = require('./Workbench');
    createRoot(host).render(<App />);
  })
  .catch(error => {
    console.error('Unable to load the local graphics runtime.', error);
    host.firstElementChild.setAttribute('role', 'alert');
    host.firstElementChild.textContent = `Unable to load the workbench: ${error.message}. Check its terminal and reload.`;
  });
