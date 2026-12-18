import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './themes.css';
import './fx/fx.css';

declare global {
  interface Window {
    api: import('../../preload').Api;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
