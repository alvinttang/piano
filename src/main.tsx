import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { SelfTest } from './components/SelfTest';
import './styles.css';

const isSelfTest = window.location.hash.includes('selftest');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>{isSelfTest ? <SelfTest /> : <App />}</React.StrictMode>,
);
