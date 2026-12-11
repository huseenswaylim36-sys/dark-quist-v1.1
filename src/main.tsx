import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

// Prevent third-party browser extension scripts (chrome-extension://) from
// surfacing extension-internal errors as uncaught application failures.
window.addEventListener(
  'error',
  (event) => {
    const stack = event.error instanceof Error ? event.error.stack || '' : '';
    if (
      (event.filename && event.filename.startsWith('chrome-extension://')) ||
      stack.includes('chrome-extension://')
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
