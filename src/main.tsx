import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

// Apply the saved background theme before first paint (no flash).
document.documentElement.dataset.theme =
  localStorage.getItem('note-theme-v1') || 'cream';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
