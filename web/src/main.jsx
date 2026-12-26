import React, { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import './theme.css';
import './app.css';
// After an update, a tab that is still open may ask for a page file that no longer exists. Reload to pick up the new version.
window.addEventListener('vite:preloadError', () => window.location.reload());
createRoot(document.getElementById('root')).render(<BrowserRouter><Suspense fallback={null}><App /></Suspense></BrowserRouter>);
